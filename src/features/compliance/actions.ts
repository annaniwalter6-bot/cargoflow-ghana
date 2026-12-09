"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { clearanceSchema, declarationSchema, permitSchema } from "./schemas";

type DbError = { code?: string; message?: string } | null;

function dbMessage(error: DbError, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "42501") return "You do not have permission to do that.";
  if (error.code === "23514" || error.code === "23000") {
    const msg = error.message ?? "";
    // Trigger messages are plain sentences; constraint names are not.
    if (msg && !/violates check constraint|_check"?$/.test(msg)) return msg;
    return "Some values are not allowed. Please check the form.";
  }
  if (error.code === "23505") return "That declaration number is already recorded on another shipment.";
  if (error.code === "23503") return "The shipment or document was not found.";
  return fallback;
}

/** Signed-in staff with compliance.manage, or an error state. */
async function managerOrError(): Promise<StaffContext | ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "compliance.manage")) {
    return errorState("Only documentation officers and managers can update customs records.");
  }
  return ctx;
}
const isState = (v: StaffContext | ActionState): v is ActionState => v.status !== "staff";

const fields = (fd: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, formString(fd, k)]));

function refresh(shipmentId: string) {
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath("/compliance");
}

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------
export async function saveDeclarationAction(formData: FormData): Promise<ActionState> {
  const ctx = await managerOrError();
  if (isState(ctx)) return ctx;
  const parsed = declarationSchema.safeParse(
    fields(formData, [
      "id", "shipmentId", "declarationType", "declarationNumber", "status", "lodgedOn", "assessedOn", "dutyPaidOn",
      "releasedOn", "dutyReceiptReference", "queryDetails", "notes",
    ]),
  );
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const v = parsed.data;
  const row = {
    declaration_type: v.declarationType,
    declaration_number: v.declarationNumber,
    status: v.status,
    lodged_on: v.lodgedOn,
    assessed_on: v.assessedOn,
    duty_paid_on: v.dutyPaidOn,
    released_on: v.releasedOn,
    duty_receipt_reference: v.dutyReceiptReference,
    query_details: v.queryDetails,
    notes: v.notes,
  };
  const db = await createClient();
  const { data, error } = v.id
    ? await db.from("customs_declarations").update(row).eq("id", v.id).eq("shipment_id", v.shipmentId).eq("company_id", ctx.company.id).select("id")
    : await db.from("customs_declarations").insert({ ...row, company_id: ctx.company.id, shipment_id: v.shipmentId }).select("id");
  if (error) return errorState(dbMessage(error, "The declaration could not be saved."));
  if (!data?.length) return errorState("Declaration not found.");
  refresh(v.shipmentId);
  return successState(v.id ? "Declaration updated." : "Declaration added.");
}

export async function deleteDeclarationAction(formData: FormData): Promise<ActionState> {
  const ctx = await managerOrError();
  if (isState(ctx)) return ctx;
  const shipmentId = formString(formData, "shipmentId");
  const db = await createClient();
  const { data, error } = await db
    .from("customs_declarations")
    .delete()
    .eq("id", formString(formData, "id"))
    .eq("shipment_id", shipmentId)
    .eq("company_id", ctx.company.id)
    .select("id");
  if (error) return errorState(dbMessage(error, "The declaration could not be removed."));
  if (!data?.length) return errorState("Declaration not found.");
  refresh(shipmentId);
  return successState("Declaration removed.");
}

// ---------------------------------------------------------------------------
// Permits
// ---------------------------------------------------------------------------
export async function savePermitAction(formData: FormData): Promise<ActionState> {
  const ctx = await managerOrError();
  if (isState(ctx)) return ctx;
  const parsed = permitSchema.safeParse(
    fields(formData, [
      "id", "shipmentId", "permitType", "description", "issuingAgency", "permitNumber", "status", "appliedOn", "issuedOn",
      "expiresOn", "documentId", "notes",
    ]),
  );
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const v = parsed.data;
  const row = {
    permit_type: v.permitType,
    description: v.description,
    issuing_agency: v.issuingAgency,
    permit_number: v.permitNumber,
    status: v.status,
    applied_on: v.appliedOn,
    issued_on: v.issuedOn,
    expires_on: v.expiresOn,
    document_id: v.documentId,
    notes: v.notes,
  };
  const db = await createClient();
  const { data, error } = v.id
    ? await db.from("shipment_permits").update(row).eq("id", v.id).eq("shipment_id", v.shipmentId).eq("company_id", ctx.company.id).select("id")
    : await db.from("shipment_permits").insert({ ...row, company_id: ctx.company.id, shipment_id: v.shipmentId }).select("id");
  if (error) return errorState(dbMessage(error, "The permit could not be saved."));
  if (!data?.length) return errorState("Permit not found.");
  refresh(v.shipmentId);
  return successState(v.id ? "Permit updated." : "Permit added.");
}

export async function deletePermitAction(formData: FormData): Promise<ActionState> {
  const ctx = await managerOrError();
  if (isState(ctx)) return ctx;
  const shipmentId = formString(formData, "shipmentId");
  const db = await createClient();
  const { data, error } = await db
    .from("shipment_permits")
    .delete()
    .eq("id", formString(formData, "id"))
    .eq("shipment_id", shipmentId)
    .eq("company_id", ctx.company.id)
    .select("id");
  if (error) return errorState(dbMessage(error, "The permit could not be removed."));
  if (!data?.length) return errorState("Permit not found.");
  refresh(shipmentId);
  return successState("Permit removed.");
}

// ---------------------------------------------------------------------------
// Release dates (one record per shipment)
// ---------------------------------------------------------------------------
export async function saveClearanceAction(formData: FormData): Promise<ActionState> {
  const ctx = await managerOrError();
  if (isState(ctx)) return ctx;
  const parsed = clearanceSchema.safeParse(
    fields(formData, [
      "shipmentId", "customs_released_on", "port_charges_paid_on", "delivery_order_on", "terminal_released_on",
      "gate_out_on", "gate_in_on", "loaded_on", "notes",
    ]),
  );
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const { shipmentId, ...dates } = parsed.data;
  // Only the fields shown for this direction are submitted; keep the others as they are.
  const submitted: Partial<typeof dates> = {};
  for (const key of Object.keys(dates) as (keyof typeof dates)[]) {
    if (formData.has(key)) submitted[key] = dates[key];
  }

  const db = await createClient();
  const { data: existing } = await db.from("shipment_clearance").select("id").eq("shipment_id", shipmentId).maybeSingle();
  const { error } = existing
    ? await db.from("shipment_clearance").update(submitted).eq("id", existing.id).eq("company_id", ctx.company.id)
    : await db.from("shipment_clearance").insert({ ...submitted, company_id: ctx.company.id, shipment_id: shipmentId });
  if (error) return errorState(dbMessage(error, "The release dates could not be saved."));
  refresh(shipmentId);
  return successState("Release dates saved.");
}
