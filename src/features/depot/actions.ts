"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { dispatchQueuedAlerts } from "@/features/alerts/dispatch";
import { createClient } from "@/lib/supabase/server";

import { parseDepotBatch, weighingSchema, type DepotRowInput } from "./schemas";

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

const SHARED_KEYS = ["shipmentId", "eventType", "location", "notes"] as const;

function readRows(formData: FormData): DepotRowInput[] {
  const text = (k: string) => formData.getAll(k).map((v) => (typeof v === "string" ? v.trim() : ""));
  const numbers = text("containerNumber");
  const sizes = text("sizeType");
  const seals = text("sealNumber");
  return numbers.map((containerNumber, i) => ({ containerNumber, sizeType: sizes[i] ?? "", sealNumber: seals[i] ?? "" }));
}

/** Echoes the shared fields and the given container lines back to the form. */
function echo(shared: Record<string, string>, rows: DepotRowInput[]): Record<string, string> {
  return { ...shared, rows: JSON.stringify(rows) };
}

/**
 * Records one or more containers on a case (the "+" on Depot Entry adds lines).
 * Each container goes through record_depot_container, which is safe to repeat,
 * so a retry after a partial failure never duplicates anything.
 */
export async function recordDepotContainersAction(formData: FormData): Promise<ActionState> {
  const ctx = await recorderOrError();
  if (isState(ctx)) return ctx;
  const shared = formValues(formData, SHARED_KEYS);
  const batch = parseDepotBatch(shared, readRows(formData));
  if (!batch.ok) return errorState(batch.message, batch.fieldErrors, echo(shared, batch.rows));

  const db = await createClient();
  const done: string[] = [];
  const failed: DepotRowInput[] = [];
  const fieldErrors: Record<string, string> = {};
  let firstError = "";
  for (const row of batch.rows) {
    const { error } = await db.rpc("record_depot_container", {
      p_shipment_id: batch.shared.shipmentId,
      p_container_number: row.containerNumber,
      p_size_type: row.sizeType,
      p_seal_number: row.sealNumber ?? undefined,
      p_event_type: batch.shared.eventType ?? undefined,
      p_location: batch.shared.location ?? undefined,
      p_notes: batch.shared.notes ?? undefined,
    });
    if (error) {
      const message = dbMessage(error, "The container could not be recorded.");
      fieldErrors[`containerNumber.${failed.length}`] = message;
      failed.push({ containerNumber: row.containerNumber, sizeType: row.sizeType, sealNumber: row.sealNumber ?? "" });
      firstError ||= message;
      if (error.code === "42501") break;
    } else {
      done.push(row.containerNumber);
    }
  }
  if (done.length > 0) {
    // Email the documentation team, after the response is sent.
    after(() => dispatchQueuedAlerts());
    revalidatePath("/depot");
    revalidatePath(`/shipments/${batch.shared.shipmentId}`);
    revalidatePath("/containers");
  }
  if (failed.length > 0) {
    const recorded = done.length ? `${done.length} recorded (${done.join(", ")}). ` : "";
    const left = failed.length === 1 ? "This container was not recorded" : `These ${failed.length} containers were not recorded`;
    return errorState(`${recorded}${left}: ${firstError}`, fieldErrors, echo(shared, failed));
  }
  const [only] = done;
  return successState(
    done.length === 1 && only
      ? `${only} recorded. The documentation team can see it on the case now.`
      : `${done.length} containers recorded: ${done.join(", ")}. The documentation team can see them on the case now.`,
  );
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
