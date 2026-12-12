"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { todayGh } from "@/features/dashboard/metrics";
import { getAuthContext, type ClientContext } from "@/lib/auth/context";
import { errorState, formString, formValues, zodFieldErrors, type ActionState } from "@/lib/forms";
import { dispatchQueuedAlerts } from "@/features/alerts/dispatch";
import { createClient } from "@/lib/supabase/server";

import { BOOKING_REQUEST_FIELDS, bookingRequestSchema } from "./schemas";

/**
 * Client portal booking actions. Clients never write to tables: the
 * `portal_*_booking_request` database functions check that the client record
 * belongs to the signed-in portal user and is active.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERIC = "Your request could not be sent. Please try again or contact us.";

async function portalUser(): Promise<ClientContext | null> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  return ctx.status === "client" ? ctx : null;
}

function friendly(error: { code?: string; message?: string }): string {
  const msg = error.message ?? "";
  if ((error.code === "23514" || error.code === "42501") && msg && !/violates|row-level security/i.test(msg)) return msg;
  return GENERIC;
}

export async function submitBookingRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await portalUser();
  if (!ctx) return errorState("Only client accounts can request bookings here.");
  const values = formValues(formData, BOOKING_REQUEST_FIELDS);
  const parsed = bookingRequestSchema(todayGh()).safeParse(values);
  if (!parsed.success) return errorState("Please check the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;
  if (!ctx.clientIds.includes(v.clientId)) return errorState("Choose one of your accounts.", { clientId: "Choose one of your accounts" }, values);

  const db = await createClient();
  const { data, error } = await db.rpc("portal_submit_booking_request", {
    p_client_id: v.clientId,
    p_submission_id: v.submissionId,
    p_direction: v.direction,
    p_load_type: v.loadType,
    p_commodity: v.commodity,
    p_port_of_loading: v.portOfLoading,
    p_port_of_discharge: v.portOfDischarge,
    p_container_size: v.loadType === "fcl" ? (v.containerSize ?? undefined) : undefined,
    p_container_count: v.loadType === "fcl" ? (v.containerCount ?? undefined) : undefined,
    p_gross_weight_kg: v.grossWeightKg !== null ? Number(v.grossWeightKg) : undefined,
    p_volume_cbm: v.volumeCbm !== null ? Number(v.volumeCbm) : undefined,
    p_final_destination: v.finalDestination ?? undefined,
    p_preferred_date: v.preferredDate ?? undefined,
    p_cargo_address: v.cargoAddress ?? undefined,
    p_notes: v.notes ?? undefined,
  });
  const created = data?.[0];
  if (error || !created) return errorState(error ? friendly(error) : GENERIC, undefined, values);

  // Email the staff who handle bookings, after the response is sent.
  after(() => dispatchQueuedAlerts());
  revalidatePath("/portal/bookings");
  redirect(`/portal/bookings?sent=${encodeURIComponent(created.request_number)}`);
}

export async function cancelBookingRequestAction(formData: FormData): Promise<void> {
  const ctx = await portalUser();
  const id = formString(formData, "requestId");
  if (!ctx || !UUID_RE.test(id)) redirect("/portal/bookings?error=cancel");
  const db = await createClient();
  const { error } = await db.rpc("portal_cancel_booking_request", { p_request_id: id });
  revalidatePath("/portal/bookings");
  redirect(error ? "/portal/bookings?error=cancel" : "/portal/bookings?cancelled=1");
}
