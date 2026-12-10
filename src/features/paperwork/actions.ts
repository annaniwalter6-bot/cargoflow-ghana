"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { paperworkSchema, vgmSchema } from "./schemas";

type DbError = { code?: string; message?: string } | null;

function dbMessage(error: DbError, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "42501") return "You do not have permission to do that.";
  if (error.code === "23514" || error.code === "23000") {
    const msg = error.message ?? "";
    if (msg && !/violates check constraint|_check"?$/.test(msg)) return msg;
    return "Some values are not allowed. Please check the form.";
  }
  if (error.code === "23505") return "This container already has a VGM record.";
  return fallback;
}

async function docsOrError(): Promise<StaffContext | ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "documents.manage")) {
    return errorState("Only documentation staff can update the VGM and shipping-line paperwork.");
  }
  return ctx;
}
const isState = (v: StaffContext | ActionState): v is ActionState => v.status !== "staff";

const VGM_KEYS = [
  "id", "shipmentId", "shipmentContainerId", "grossMassKg", "method", "weighbridgeTicket", "weighedOn", "signatoryName",
  "status", "submittedOn", "rejectionReason", "notes",
] as const;

export async function saveVgmAction(formData: FormData): Promise<ActionState> {
  const ctx = await docsOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, VGM_KEYS);
  const parsed = vgmSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const v = parsed.data;
  const row = {
    gross_mass_kg: v.grossMassKg === null ? null : Number(v.grossMassKg),
    method: v.method,
    weighbridge_ticket: v.weighbridgeTicket,
    weighed_on: v.weighedOn,
    signatory_name: v.signatoryName,
    status: v.status,
    submitted_on: v.status === "draft" ? null : v.submittedOn,
    rejection_reason: v.status === "rejected" ? v.rejectionReason : null,
    notes: v.notes,
  };
  const db = await createClient();
  const { data, error } = v.id
    ? await db.from("container_vgm").update(row).eq("id", v.id).eq("company_id", ctx.company.id).select("id")
    : await db
        .from("container_vgm")
        .insert({ ...row, company_id: ctx.company.id, shipment_container_id: v.shipmentContainerId, shipment_id: v.shipmentId })
        .select("id");
  if (error) return errorState(dbMessage(error, "The VGM could not be saved."), undefined, raw);
  if (!data?.length) return errorState("VGM not found.");
  revalidatePath(`/shipments/${v.shipmentId}`);
  revalidatePath("/depot");
  return successState("VGM saved.");
}

const PAPER_KEYS = ["shipmentId", "siSubmittedOn", "siReference", "draftBlReceivedOn", "draftBlApprovedOn", "blIssuedOn", "blReleaseType", "notes"] as const;

export async function savePaperworkAction(formData: FormData): Promise<ActionState> {
  const ctx = await docsOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, PAPER_KEYS);
  const parsed = paperworkSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const v = parsed.data;
  const db = await createClient();
  const row = {
    si_submitted_on: v.siSubmittedOn,
    si_reference: v.siReference,
    draft_bl_received_on: v.draftBlReceivedOn,
    draft_bl_approved_on: v.draftBlApprovedOn,
    bl_issued_on: v.blIssuedOn,
    bl_release_type: v.blReleaseType,
    notes: v.notes,
  };
  const { data: existing } = await db.from("shipment_documentation").select("id").eq("shipment_id", v.shipmentId).maybeSingle();
  const { error } = existing
    ? await db.from("shipment_documentation").update(row).eq("id", existing.id).eq("company_id", ctx.company.id)
    : await db.from("shipment_documentation").insert({ ...row, company_id: ctx.company.id, shipment_id: v.shipmentId });
  if (error) return errorState(dbMessage(error, "The paperwork could not be saved."), undefined, raw);
  revalidatePath(`/shipments/${v.shipmentId}`);
  return successState("Shipping-line paperwork saved.");
}
