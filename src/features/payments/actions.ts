"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { issuePathErrors } from "@/features/invoices/schemas";
import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { PAYMENT_FIELDS, allocationsSchema, parseAllocationsJson, paymentSchema, reversePaymentSchema, toRpcAllocations } from "./schemas";

/**
 * Payment actions. Recording and allocating go through the transactional
 * `record_client_payment` / `allocate_client_payment` functions, which insert
 * into the existing tables so their triggers do the work (receipt number,
 * exchange rate, journal, allocation rules, invoice paid status, FX
 * differences). Reversal uses the existing `reverse_client_payment`.
 * Every action re-checks finance.manage; RLS re-enforces it.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DENIED = "You do not have permission to do that.";

async function financeManager(): Promise<StaffContext | null> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "finance.manage")) return null;
  return ctx;
}

/** Messages raised by the finance triggers/functions are user-facing; anything else stays generic. */
function dbError(error: { code?: string; message?: string }, fallback: string): string {
  const msg = error.message ?? "";
  if (error.code === "42501") return /not found or not permitted|row-level security/i.test(msg) || !msg ? DENIED : msg;
  if (error.code === "23514" || error.code === "22023" || error.code === "P0001") {
    return /violates check constraint/.test(msg) ? "Some values are not allowed. Please check the form." : msg || fallback;
  }
  if (error.code === "23503") return "A linked record was not found or belongs to another company.";
  if (error.code === "22003") return "A number is too large.";
  return fallback;
}

function revalidatePayments(invoiceIds: string[] = []) {
  revalidatePath("/payments");
  revalidatePath("/invoices");
  for (const id of invoiceIds) revalidatePath(`/invoices/${id}`);
}

export async function recordPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await financeManager();
  if (!ctx) return errorState(DENIED);
  const values = formValues(formData, [...PAYMENT_FIELDS, "allocations", "confirmDuplicate"]);
  const parsed = paymentSchema.safeParse({ ...values, allocations: parseAllocationsJson(values.allocations ?? "") });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", issuePathErrors(parsed.error), values);
  const v = parsed.data;
  if (v.currency === "GHS" && v.exchangeRate) {
    return errorState("Please correct the highlighted fields.", { exchangeRate: "GHS is the base currency; leave the rate blank" }, values);
  }

  const db = await createClient();

  // Already recorded by this very submission (double click, retried request): show it, change nothing.
  const { data: replay } = await db
    .from("client_payments")
    .select("id")
    .eq("company_id", ctx.company.id)
    .eq("submission_id", v.submissionId)
    .maybeSingle();
  if (replay) redirect(`/payments/${replay.id}?recorded=1`);

  // Possible duplicate of an earlier, separate entry: same client, amount, currency and reference/date.
  if (values.confirmDuplicate !== "1") {
    let dup = db
      .from("client_payments")
      .select("receipt_number")
      .eq("company_id", ctx.company.id)
      .eq("client_id", v.clientId)
      .eq("status", "recorded")
      .eq("amount", Number(v.amount))
      .eq("currency", v.currency);
    dup = v.reference ? dup.eq("reference", v.reference) : dup.eq("received_on", v.receivedOn);
    const { data: dups } = await dup.limit(3);
    if (dups && dups.length > 0) {
      return {
        ...errorState(
          `This looks like a payment already recorded (${dups.map((d) => d.receipt_number).join(", ")}): same client, amount and ${v.reference ? "reference" : "date"}. Tick the box to record it anyway.`,
          { confirmDuplicate: "Confirm this is a separate payment" },
          values,
        ),
      };
    }
  }

  const { data: paymentId, error } = await db.rpc("record_client_payment", {
    p_company_id: ctx.company.id,
    p_client_id: v.clientId,
    p_received_on: v.receivedOn,
    p_amount: Number(v.amount),
    p_currency: v.currency,
    p_method: v.method,
    p_deposit_account_id: v.depositAccountId,
    p_submission_id: v.submissionId,
    ...(v.exchangeRate ? { p_exchange_rate: Number(v.exchangeRate) } : {}),
    ...(v.reference ? { p_reference: v.reference } : {}),
    ...(v.notes ? { p_notes: v.notes } : {}),
    p_allocations: toRpcAllocations(v.allocations),
  });
  if (error) {
    // A concurrent request with the same submission id won the race: show that payment.
    if (error.code === "23505") {
      const { data: winner } = await db.from("client_payments").select("id").eq("company_id", ctx.company.id).eq("submission_id", v.submissionId).maybeSingle();
      if (winner) redirect(`/payments/${winner.id}?recorded=1`);
    }
    return errorState(dbError(error, "The payment could not be recorded."), undefined, values);
  }

  revalidatePayments(v.allocations.map((a) => a.invoiceId));
  redirect(`/payments/${paymentId}?recorded=1`);
}

export async function allocatePaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await financeManager();
  if (!ctx) return errorState(DENIED);
  const paymentId = formString(formData, "paymentId");
  const values = formValues(formData, ["allocations"]);
  if (!UUID_RE.test(paymentId)) return errorState("Payment not found.");
  const parsed = allocationsSchema.safeParse(parseAllocationsJson(values.allocations ?? ""));
  if (!parsed.success) return errorState("Please correct the highlighted fields.", issuePathErrors(parsed.error, "allocations"), values);
  if (parsed.data.length === 0) return errorState("Select at least one invoice and enter an amount.", undefined, values);

  const db = await createClient();
  const { error } = await db.rpc("allocate_client_payment", { p_payment_id: paymentId, p_allocations: toRpcAllocations(parsed.data) });
  if (error) return errorState(dbError(error, "The allocation could not be saved."), undefined, values);

  revalidatePayments(parsed.data.map((a) => a.invoiceId));
  revalidatePath(`/payments/${paymentId}`);
  redirect(`/payments/${paymentId}?event=allocated`);
}

export async function reversePaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await financeManager();
  if (!ctx) return errorState(DENIED);
  const paymentId = formString(formData, "paymentId");
  const values = formValues(formData, ["reason"]);
  if (!UUID_RE.test(paymentId)) return errorState("Payment not found.", undefined, values);
  const parsed = reversePaymentSchema.safeParse(values);
  if (!parsed.success) return errorState("A reason is required.", issuePathErrors(parsed.error), values);

  const db = await createClient();
  const { data: allocations } = await db.from("payment_allocations").select("invoice_id").eq("payment_id", paymentId);
  const { error } = await db.rpc("reverse_client_payment", { p_payment_id: paymentId, p_reason: parsed.data.reason });
  if (error) return errorState(dbError(error, "The payment could not be reversed."), undefined, values);

  revalidatePayments((allocations ?? []).map((a) => a.invoice_id));
  revalidatePath(`/payments/${paymentId}`);
  redirect(`/payments/${paymentId}?event=reversed`);
}
