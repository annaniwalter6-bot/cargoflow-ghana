"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { issuePathErrors, issueInvoiceSchema, rejectInvoiceSchema } from "./schemas";

/**
 * Thin wrappers over the existing workflow RPCs (submit_invoice,
 * approve_invoice, reject_invoice, issue_invoice). The database decides every
 * rule — status transitions, separation of duties, numbering, tax-rate checks,
 * journal posting — and records the change in the audit log. These actions only
 * re-check the permission up front, translate errors for the user and, on
 * success, redirect to the invoice with an `event` flag for the status banner.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DENIED = "You do not have permission to do that.";

async function staffWith(permission: Permission): Promise<StaffContext | null> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, permission)) return null;
  return ctx;
}

/** The workflow RPCs raise user-facing messages for rule violations; anything else stays generic. */
function rpcError(error: { code?: string; message?: string }, fallback: string): string {
  const msg = error.message ?? "";
  if (error.code === "42501") return msg === "Invoice not found or not permitted" || !msg ? DENIED : msg;
  if (error.code === "23514" || error.code === "P0001") return msg || fallback;
  if (error.code === "22003") return "A number is too large.";
  return fallback;
}

function revalidateInvoice(id: string) {
  revalidatePath("/invoices");
  revalidatePath("/invoices/approvals");
  revalidatePath(`/invoices/${id}`);
}

function invoiceIdFrom(formData: FormData): string | null {
  const id = formString(formData, "invoiceId");
  return UUID_RE.test(id) ? id : null;
}

export async function submitInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await staffWith("invoices.draft"))) return errorState(DENIED);
  const id = invoiceIdFrom(formData);
  if (!id) return errorState("Invoice not found.");
  const db = await createClient();
  const { error } = await db.rpc("submit_invoice", { p_invoice_id: id });
  if (error) return errorState(rpcError(error, "The invoice could not be submitted."));
  revalidateInvoice(id);
  redirect(`/invoices/${id}?event=submitted`);
}

export async function approveInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await staffWith("invoices.approve"))) return errorState(DENIED);
  const id = invoiceIdFrom(formData);
  if (!id) return errorState("Invoice not found.");
  const db = await createClient();
  const { error } = await db.rpc("approve_invoice", { p_invoice_id: id });
  if (error) return errorState(rpcError(error, "The invoice could not be approved."));
  revalidateInvoice(id);
  redirect(`/invoices/${id}?event=approved`);
}

export async function rejectInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await staffWith("invoices.approve"))) return errorState(DENIED);
  const id = invoiceIdFrom(formData);
  const values = formValues(formData, ["reason"]);
  if (!id) return errorState("Invoice not found.", undefined, values);
  const parsed = rejectInvoiceSchema.safeParse(values);
  if (!parsed.success) return errorState("A rejection reason is required.", issuePathErrors(parsed.error), values);
  const db = await createClient();
  const { error } = await db.rpc("reject_invoice", { p_invoice_id: id, p_reason: parsed.data.reason });
  if (error) return errorState(rpcError(error, "The invoice could not be sent back."), undefined, values);
  revalidateInvoice(id);
  redirect(`/invoices/${id}?event=sent_back`);
}

export async function issueInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await staffWith("invoices.approve"))) return errorState(DENIED);
  const id = invoiceIdFrom(formData);
  const values = formValues(formData, ["issueDate", "exchangeRate"]);
  if (!id) return errorState("Invoice not found.", undefined, values);
  const parsed = issueInvoiceSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", issuePathErrors(parsed.error), values);

  const db = await createClient();
  const args: { p_invoice_id: string; p_issue_date?: string; p_exchange_rate?: number } = { p_invoice_id: id };
  if (parsed.data.issueDate) args.p_issue_date = parsed.data.issueDate;
  if (parsed.data.exchangeRate) args.p_exchange_rate = Number(parsed.data.exchangeRate);
  // The database allocates the gap-free number, fixes the rate and posts the journal.
  const { error } = await db.rpc("issue_invoice", args);
  if (error) return errorState(rpcError(error, "The invoice could not be issued."), undefined, values);
  revalidateInvoice(id);
  redirect(`/invoices/${id}?event=issued`);
}
