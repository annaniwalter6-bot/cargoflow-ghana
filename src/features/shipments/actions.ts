"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { managePermissionFor, type Direction } from "./constants";
import {
  SHIPMENT_FORM_FIELDS,
  adhocMilestoneSchema,
  containerEventSchema,
  createShipmentSchema,
  documentRegistrationSchema,
  ghanaLocalToIso,
  linkContainerSchema,
  milestoneUpdateSchema,
  statusChangeSchema,
  toShipmentColumns,
  updateShipmentSchema,
  voidEventSchema,
} from "./schemas";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Messages raised by our own database guards are safe to show; others are generic. */
function dbErrorMessage(error: { code?: string; message?: string } | null, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "42501") return "You do not have permission to do that.";
  if (error.code === "23514" || error.code === "23000") {
    const msg = error.message ?? "";
    // Our trigger messages are plain sentences; constraint names are not.
    if (msg && !/violates check constraint|_check"?$/.test(msg)) return msg;
    return "Some values are not allowed. Please check the form.";
  }
  if (error.code === "23505") return "That record already exists.";
  if (error.code === "23503") return "A linked record was not found or belongs to another company.";
  return fallback;
}

async function staffOrError(): Promise<StaffContext | ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff") return errorState("You do not have permission to do that.");
  return ctx;
}

const isState = (v: StaffContext | ActionState): v is ActionState => "status" in v && v.status !== "staff";

async function shipmentDirection(db: Db, shipmentId: string): Promise<Direction | null> {
  const { data } = await db.from("shipments").select("direction").eq("id", shipmentId).maybeSingle();
  return (data?.direction as Direction | undefined) ?? null;
}

function canManage(ctx: StaffContext, direction: Direction | null): boolean {
  return direction !== null && hasPermission(ctx.permissions, managePermissionFor(direction));
}

// ---------------------------------------------------------------------------
// Shipments
// ---------------------------------------------------------------------------
export async function createShipmentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const values = formValues(formData, SHIPMENT_FORM_FIELDS);
  const parsed = createShipmentSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  if (!canManage(ctx, parsed.data.direction)) {
    return errorState(`Your role cannot book ${parsed.data.direction} shipments.`, undefined, values);
  }

  const db = await createClient();
  const { data, error } = await db
    .from("shipments")
    .insert({ company_id: ctx.company.id, direction: parsed.data.direction, ...toShipmentColumns(parsed.data) })
    .select("id")
    .single();
  if (error || !data) return errorState(dbErrorMessage(error, "The shipment could not be saved."), undefined, values);

  revalidatePath("/shipments");
  redirect(`/shipments/${data.id}?created=1`);
}

export async function updateShipmentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const shipmentId = formString(formData, "shipmentId");
  const values = formValues(formData, SHIPMENT_FORM_FIELDS);
  const parsed = updateShipmentSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);

  const db = await createClient();
  if (!canManage(ctx, await shipmentDirection(db, shipmentId))) {
    return errorState("You do not have permission to edit this shipment.", undefined, values);
  }
  const { data, error } = await db.from("shipments").update(toShipmentColumns(parsed.data)).eq("id", shipmentId).select("id");
  if (error || !data?.length) return errorState(dbErrorMessage(error, "The shipment could not be saved."), undefined, values);

  revalidatePath(`/shipments/${shipmentId}`);
  redirect(`/shipments/${shipmentId}?updated=1`);
}

export async function changeShipmentStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const parsed = statusChangeSchema.safeParse({
    shipmentId: formString(formData, "shipmentId"),
    toStatus: formString(formData, "toStatus"),
    note: formString(formData, "note"),
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));

  const db = await createClient();
  const { error } = await db.rpc("change_shipment_status", {
    p_shipment_id: parsed.data.shipmentId,
    p_to_status: parsed.data.toStatus,
    p_note: parsed.data.note || undefined,
  });
  if (error) return errorState(dbErrorMessage(error, "The status could not be changed."));
  revalidatePath(`/shipments/${parsed.data.shipmentId}`);
  return successState("Status updated.");
}

// ---------------------------------------------------------------------------
// Milestones
// ---------------------------------------------------------------------------
export async function updateMilestoneAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const shipmentId = formString(formData, "shipmentId");
  const parsed = milestoneUpdateSchema.safeParse({
    milestoneId: formString(formData, "milestoneId"),
    status: formString(formData, "status"),
    responsibleId: formString(formData, "responsibleId"),
    dueOn: formString(formData, "dueOn"),
    notes: formString(formData, "notes"),
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));

  const db = await createClient();
  const manager = canManage(ctx, await shipmentDirection(db, shipmentId));
  // Managers edit everything; the responsible person may only progress + note.
  const patch = manager
    ? { status: parsed.data.status, responsible_id: parsed.data.responsibleId, due_on: parsed.data.dueOn, notes: parsed.data.notes }
    : { status: parsed.data.status, notes: parsed.data.notes };
  const { data, error } = await db
    .from("shipment_milestones")
    .update(patch)
    .eq("id", parsed.data.milestoneId)
    .eq("shipment_id", shipmentId)
    .select("id");
  if (error) return errorState(dbErrorMessage(error, "The milestone could not be updated."));
  if (!data?.length) return errorState("You can only update milestones you manage or are responsible for.");
  revalidatePath(`/shipments/${shipmentId}`);
  return successState("Milestone updated.");
}

export async function addMilestoneAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const parsed = adhocMilestoneSchema.safeParse({
    shipmentId: formString(formData, "shipmentId"),
    name: formString(formData, "name"),
    isRequired: formString(formData, "isRequired") === "on",
    sortOrder: formString(formData, "sortOrder"),
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const db = await createClient();
  const { error } = await db.from("shipment_milestones").insert({
    company_id: ctx.company.id,
    shipment_id: parsed.data.shipmentId,
    name: parsed.data.name,
    is_required: parsed.data.isRequired,
    sort_order: parsed.data.sortOrder ?? 1000,
  });
  if (error) return errorState(dbErrorMessage(error, "The milestone could not be added."));
  revalidatePath(`/shipments/${parsed.data.shipmentId}`);
  return successState("Milestone added.");
}

export async function removeMilestoneAction(formData: FormData): Promise<void> {
  const ctx = await getAuthContext();
  if (ctx.status !== "staff") return;
  const shipmentId = formString(formData, "shipmentId");
  const db = await createClient();
  // RLS only allows removing ad-hoc milestones of shipments the user manages.
  await db.from("shipment_milestones").delete().eq("id", formString(formData, "milestoneId")).eq("shipment_id", shipmentId);
  revalidatePath(`/shipments/${shipmentId}`);
}

// ---------------------------------------------------------------------------
// Containers and movements
// ---------------------------------------------------------------------------
export async function linkContainerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const keys = ["shipmentId", "containerNumber", "sizeType", "shippingLineId", "sealNumber", "demurrageFreeDays", "detentionFreeDays"] as const;
  const values = formValues(formData, keys);
  const parsed = linkContainerSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;

  const db = await createClient();
  if (!canManage(ctx, await shipmentDirection(db, v.shipmentId))) {
    return errorState("You do not have permission to change this shipment's containers.", undefined, values);
  }

  // Reuse the container master record if this company already knows the container.
  let { data: container } = await db
    .from("containers")
    .select("id")
    .eq("company_id", ctx.company.id)
    .eq("container_number", v.containerNumber)
    .maybeSingle();
  if (!container) {
    const created = await db
      .from("containers")
      .insert({ company_id: ctx.company.id, container_number: v.containerNumber, size_type: v.sizeType, shipping_line_id: v.shippingLineId })
      .select("id")
      .single();
    if (created.error) return errorState(dbErrorMessage(created.error, "The container could not be saved."), undefined, values);
    container = created.data;
  }

  const { error } = await db.from("shipment_containers").insert({
    company_id: ctx.company.id,
    shipment_id: v.shipmentId,
    container_id: container.id,
    seal_number: v.sealNumber,
    demurrage_free_days: v.demurrageFreeDays,
    detention_free_days: v.detentionFreeDays,
  });
  if (error) {
    const message = error.code === "23505" ? "This container is already on the shipment." : dbErrorMessage(error, "The container could not be added.");
    return errorState(message, undefined, values);
  }
  revalidatePath(`/shipments/${v.shipmentId}`);
  return successState(`Container ${v.containerNumber} added.`);
}

export async function unlinkContainerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const shipmentId = formString(formData, "shipmentId");
  const db = await createClient();
  const { data, error } = await db
    .from("shipment_containers")
    .delete()
    .eq("id", formString(formData, "shipmentContainerId"))
    .eq("shipment_id", shipmentId)
    .select("id");
  if (error) return errorState(dbErrorMessage(error, "The container could not be removed."));
  if (!data?.length) return errorState("You do not have permission to remove this container.");
  revalidatePath(`/shipments/${shipmentId}`);
  return successState("Container removed from the shipment.");
}

export async function recordContainerEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const parsed = containerEventSchema.safeParse({
    shipmentId: formString(formData, "shipmentId"),
    containerId: formString(formData, "containerId"),
    eventType: formString(formData, "eventType"),
    occurredAt: formString(formData, "occurredAt"),
    location: formString(formData, "location"),
    notes: formString(formData, "notes"),
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const v = parsed.data;
  const db = await createClient();
  const { error } = await db.from("container_events").insert({
    company_id: ctx.company.id,
    container_id: v.containerId,
    shipment_id: v.shipmentId,
    event_type: v.eventType,
    occurred_at: ghanaLocalToIso(v.occurredAt),
    location: v.location,
    notes: v.notes,
  });
  if (error) {
    const msg = /occurred_at/.test(error.message ?? "") ? "Movements cannot be dated in the future." : dbErrorMessage(error, "The movement could not be recorded.");
    return errorState(msg);
  }
  revalidatePath(`/shipments/${v.shipmentId}`);
  revalidatePath("/containers");
  return successState("Movement recorded.");
}

export async function voidContainerEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  const shipmentId = formString(formData, "shipmentId");
  const parsed = voidEventSchema.safeParse({ eventId: formString(formData, "eventId"), reason: formString(formData, "reason") });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const db = await createClient();
  const { data, error } = await db
    .from("container_events")
    .update({ void_reason: parsed.data.reason })
    .eq("id", Number(parsed.data.eventId))
    .select("id");
  if (error) return errorState(dbErrorMessage(error, "The movement could not be voided."));
  if (!data?.length) return errorState("You do not have permission to void this movement.");
  revalidatePath(`/shipments/${shipmentId}`);
  return successState("Movement voided.");
}

// ---------------------------------------------------------------------------
// Documents (file uploaded from the browser under Storage RLS, then registered)
// ---------------------------------------------------------------------------
export async function registerDocumentAction(input: {
  shipmentId: string;
  milestoneId: string;
  documentType: string;
  title: string;
  storagePath: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  /** Shown to the shipment's client in the portal (default: yes). */
  clientVisible?: boolean;
}): Promise<ActionState> {
  const ctx = await staffOrError();
  if (isState(ctx)) return ctx;
  if (!hasPermission(ctx.permissions, "documents.manage")) return errorState("You do not have permission to upload documents.");
  const parsed = documentRegistrationSchema.safeParse(input);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const v = parsed.data;
  if (!v.storagePath.startsWith(`${ctx.company.id}/${v.shipmentId}/`)) return errorState("Invalid upload path.");

  const db = await createClient();
  const { error } = await db.from("shipment_documents").insert({
    company_id: ctx.company.id,
    shipment_id: v.shipmentId,
    milestone_id: v.milestoneId,
    document_type: v.documentType,
    title: v.title,
    storage_path: v.storagePath,
    file_name: v.fileName,
    content_type: v.contentType,
    size_bytes: v.sizeBytes,
    client_visible: v.clientVisible,
  });
  if (error) {
    // Don't leave an orphaned file behind.
    await db.storage.from("shipment-documents").remove([v.storagePath]);
    return errorState(dbErrorMessage(error, "The document could not be saved."));
  }
  revalidatePath(`/shipments/${v.shipmentId}`);
  revalidatePath("/documents");
  return successState(v.clientVisible ? "Document uploaded. The client can see it in their portal." : "Document uploaded. It is internal: the client cannot see it.");
}

/** Shares a document with the shipment's client, or makes it internal. Audited by the database. */
export async function setDocumentClientVisibilityAction(formData: FormData): Promise<void> {
  const ctx = await getAuthContext();
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "documents.manage")) return;
  const shipmentId = formString(formData, "shipmentId");
  const documentId = formString(formData, "documentId");
  const visible = formString(formData, "visible") === "true";
  const db = await createClient();
  await db.from("shipment_documents").update({ client_visible: visible }).eq("id", documentId).eq("company_id", ctx.company.id);
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath("/documents");
}

export async function deleteDocumentAction(formData: FormData): Promise<void> {
  const ctx = await getAuthContext();
  if (ctx.status !== "staff" || !hasAnyPermission(ctx.permissions, ["documents.manage"])) return;
  const shipmentId = formString(formData, "shipmentId");
  const db = await createClient();
  const { data } = await db
    .from("shipment_documents")
    .delete()
    .eq("id", formString(formData, "documentId"))
    .eq("shipment_id", shipmentId)
    .select("storage_path");
  const path = data?.[0]?.storage_path;
  if (path) await db.storage.from("shipment-documents").remove([path]);
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath("/documents");
}
