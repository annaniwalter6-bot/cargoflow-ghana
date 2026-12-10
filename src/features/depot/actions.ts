"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { depotEntrySchema, weighingSchema } from "./schemas";

type DbError = { code?: string; message?: string } | null;

function dbMessage(error: DbError, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "42501") return "You do not have permission to do that.";
  if (error.code === "23514" || error.code === "23000") {
    const msg = error.message ?? "";
    if (msg && !/violates check constraint|_check"?$/.test(msg)) return msg;
    return "Some values are not allowed. Please check the form.";
  }
  if (error.code === "23505") return "A weighing is already recorded for this container.";
  return fallback;
}

async function recorderOrError(): Promise<StaffContext | ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "containers.record")) {
    return errorState("Only field officers and operations managers can record containers at the depot.");
  }
  return ctx;
}
const isState = (v: StaffContext | ActionState): v is ActionState => v.status !== "staff";

const DEPOT_KEYS = ["shipmentId", "containerNumber", "sizeType", "sealNumber", "eventType", "location", "notes"] as const;

export async function recordDepotContainerAction(formData: FormData): Promise<ActionState> {
  const ctx = await recorderOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, DEPOT_KEYS);
  const parsed = depotEntrySchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const v = parsed.data;
  const db = await createClient();
  const { error } = await db.rpc("record_depot_container", {
    p_shipment_id: v.shipmentId,
    p_container_number: v.containerNumber,
    p_size_type: v.sizeType,
    p_seal_number: v.sealNumber ?? undefined,
    p_event_type: v.eventType ?? undefined,
    p_location: v.location ?? undefined,
    p_notes: v.notes ?? undefined,
  });
  if (error) return errorState(dbMessage(error, "The container could not be recorded."), undefined, raw);
  revalidatePath("/depot");
  revalidatePath(`/shipments/${v.shipmentId}`);
  revalidatePath("/containers");
  return successState(`${v.containerNumber} recorded. The documentation team can see it on the case now.`);
}

/** Field officers record the weighbridge result; submission is documentation work. */
export async function recordWeighingAction(formData: FormData): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !(hasPermission(ctx.permissions, "containers.record") || hasPermission(ctx.permissions, "documents.manage"))) {
    return errorState("You do not have permission to record weights.");
  }
  const raw = formValues(formData, ["shipmentId", "shipmentContainerId", "grossMassKg", "method", "weighbridgeTicket", "weighedOn"]);
  const parsed = weighingSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const v = parsed.data;
  const db = await createClient();
  const row = {
    gross_mass_kg: Number(v.grossMassKg),
    method: v.method,
    weighbridge_ticket: v.weighbridgeTicket,
    weighed_on: v.weighedOn,
  };
  const existing = formString(formData, "vgmId");
  const { data, error } = existing
    ? await db.from("container_vgm").update(row).eq("id", existing).eq("company_id", ctx.company.id).select("id")
    : await db
        .from("container_vgm")
        .insert({ ...row, company_id: ctx.company.id, shipment_container_id: v.shipmentContainerId, shipment_id: v.shipmentId })
        .select("id");
  if (error) return errorState(dbMessage(error, "The weight could not be saved."), undefined, raw);
  if (!data?.length) return errorState("Weighing not found.");
  revalidatePath("/depot");
  revalidatePath(`/shipments/${v.shipmentId}`);
  return successState("Weight saved.");
}
