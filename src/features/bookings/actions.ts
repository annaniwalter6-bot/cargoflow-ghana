"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { managePermissionFor, type Direction } from "@/features/shipments/constants";
import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { PARTY_FIELDS, acceptRequestSchema, declineRequestSchema, partySchema } from "./schemas";

/**
 * Staff booking actions. Requests change only through the database functions
 * (pick_up / accept / decline_booking_request), which re-check
 * shipments.manage_<direction>; stakeholders go through RLS. Every action
 * also checks permissions here first so the user gets a clear message.
 */

type Db = Awaited<ReturnType<typeof createClient>>;
const DENIED = "You do not have permission to do that.";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function staff(): Promise<StaffContext | null> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  return ctx.status === "staff" ? ctx : null;
}

function friendly(error: { code?: string; message?: string }, fallback: string): string {
  const msg = error.message ?? "";
  if (error.code === "42501") return /row-level security/i.test(msg) || !msg ? DENIED : msg;
  if ((error.code === "23514" || error.code === "P0002") && msg && !/violates check constraint/.test(msg)) return msg;
  if (error.code === "23503") return "A linked record was not found or belongs to another company.";
  return fallback;
}

async function requestDirection(db: Db, id: string): Promise<Direction | null> {
  const { data } = await db.from("booking_requests").select("direction").eq("id", id).maybeSingle();
  return (data?.direction as Direction | undefined) ?? null;
}

async function canHandle(ctx: StaffContext, db: Db, requestId: string): Promise<boolean> {
  const direction = await requestDirection(db, requestId);
  return direction !== null && hasPermission(ctx.permissions, managePermissionFor(direction));
}

function revalidateBookings(id?: string) {
  revalidatePath("/bookings");
  if (id) revalidatePath(`/bookings/${id}`);
  revalidatePath("/dashboard");
}

export async function pickUpRequestAction(formData: FormData): Promise<void> {
  const ctx = await staff();
  const id = formString(formData, "requestId");
  if (!ctx || !UUID_RE.test(id)) redirect("/bookings");
  const db = await createClient();
  const { error } = await db.rpc("pick_up_booking_request", { p_request_id: id });
  revalidateBookings(id);
  redirect(`/bookings/${id}${error ? "?error=pickup" : "?picked=1"}`);
}

export async function acceptRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staff();
  if (!ctx) return errorState(DENIED);
  const values = formValues(formData, ["requestId", "bookingReference", "shippingLineId", "assignedTo"]);
  const parsed = acceptRequestSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;
  const db = await createClient();
  if (!(await canHandle(ctx, db, v.requestId))) return errorState(DENIED, undefined, values);

  const { data: shipmentId, error } = await db.rpc("accept_booking_request", {
    p_request_id: v.requestId,
    p_booking_reference: v.bookingReference ?? undefined,
    p_shipping_line_id: v.shippingLineId ?? undefined,
    p_assigned_to: v.assignedTo ?? undefined,
  });
  if (error || !shipmentId) return errorState(friendly(error ?? {}, "The case could not be opened."), undefined, values);

  revalidateBookings(v.requestId);
  revalidatePath("/shipments");
  redirect(`/shipments/${shipmentId}?opened=1`);
}

export async function declineRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staff();
  if (!ctx) return errorState(DENIED);
  const values = formValues(formData, ["requestId", "reason"]);
  const parsed = declineRequestSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const db = await createClient();
  if (!(await canHandle(ctx, db, parsed.data.requestId))) return errorState(DENIED, undefined, values);

  const { error } = await db.rpc("decline_booking_request", { p_request_id: parsed.data.requestId, p_reason: parsed.data.reason });
  if (error) return errorState(friendly(error, "The request could not be declined."), undefined, values);
  revalidateBookings(parsed.data.requestId);
  redirect(`/bookings/${parsed.data.requestId}?declined=1`);
}

// ---------------------------------------------------------------------------
// Stakeholders on a case
// ---------------------------------------------------------------------------
async function shipmentContext(db: Db, shipmentId: string) {
  const { data } = await db.from("shipments").select("company_id, direction").eq("id", shipmentId).maybeSingle();
  return data as { company_id: string; direction: Direction } | null;
}

export async function addPartyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staff();
  if (!ctx) return errorState(DENIED);
  const values = formValues(formData, ["shipmentId", ...PARTY_FIELDS]);
  const parsed = partySchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;
  const db = await createClient();
  const s = await shipmentContext(db, v.shipmentId);
  if (!s || !hasPermission(ctx.permissions, managePermissionFor(s.direction))) return errorState(DENIED, undefined, values);

  const { error } = await db.from("shipment_parties").insert({
    company_id: s.company_id,
    shipment_id: v.shipmentId,
    role: v.role,
    name: v.name,
    contact_person: v.contactPerson,
    phone: v.phone,
    email: v.email,
    notes: v.notes,
  });
  if (error) return errorState(friendly(error, "The stakeholder could not be saved."), undefined, values);
  revalidatePath(`/shipments/${v.shipmentId}`);
  return successState("Stakeholder added.");
}

export async function removePartyAction(formData: FormData): Promise<void> {
  const ctx = await staff();
  const shipmentId = formString(formData, "shipmentId");
  const partyId = formString(formData, "partyId");
  if (!ctx || !UUID_RE.test(shipmentId) || !UUID_RE.test(partyId)) redirect("/shipments");
  const db = await createClient();
  await db.from("shipment_parties").delete().eq("id", partyId).eq("shipment_id", shipmentId);
  revalidatePath(`/shipments/${shipmentId}`);
  redirect(`/shipments/${shipmentId}?tab=overview`);
}
