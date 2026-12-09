"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

import { isEditable } from "./constants";
import {
  INVOICE_HEADER_FIELDS,
  INVOICE_LINE_FIELDS,
  invoiceHeaderSchema,
  invoiceLineSchema,
  issuePathErrors,
  newInvoiceLinesSchema,
  parseLinesJson,
  toInvoiceColumns,
  toLineColumns,
} from "./schemas";

type Db = Awaited<ReturnType<typeof createClient>>;
type ItemInsert = Database["public"]["Tables"]["invoice_items"]["Insert"];
type ItemUpdate = Database["public"]["Tables"]["invoice_items"]["Update"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DENIED = "You do not have permission to do that.";
const NOT_DRAFT = "This invoice is no longer a draft and cannot be changed.";

/** Messages raised by our own database guards are safe to show; others are generic. */
function dbErrorMessage(error: { code?: string; message?: string } | null, fallback: string): string {
  if (!error) return fallback;
  const msg = error.message ?? "";
  if (error.code === "42501") {
    return /draft/i.test(msg) ? NOT_DRAFT : DENIED;
  }
  if (error.code === "23514" || error.code === "23000") {
    if (msg && !/violates check constraint|_check"?$|_untaxed"?$/.test(msg)) return msg;
    return "Some values are not allowed. Please check the form.";
  }
  if (error.code === "23503") return "A linked record was not found or belongs to another company.";
  if (error.code === "22003") return "A number is too large.";
  return fallback;
}

/**
 * Every invoice action re-checks `invoices.draft` on the server; the database
 * re-enforces it with RLS, column grants and the draft-only triggers.
 */
async function drafterOrError(): Promise<StaffContext | ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "invoices.draft")) return errorState(DENIED);
  return ctx;
}
const isState = (v: StaffContext | ActionState): v is ActionState => "status" in v && v.status !== "staff";

/** Loads the invoice status (RLS-scoped); null when missing or not visible. */
async function invoiceStatus(db: Db, companyId: string, invoiceId: string): Promise<string | null> {
  if (!UUID_RE.test(invoiceId)) return null;
  const { data } = await db.from("invoices").select("status").eq("company_id", companyId).eq("id", invoiceId).maybeSingle();
  return data?.status ?? null;
}

async function requireDraft(db: Db, companyId: string, invoiceId: string): Promise<ActionState | null> {
  const status = await invoiceStatus(db, companyId, invoiceId);
  if (status === null) return errorState("Invoice not found.");
  if (!isEditable(status)) return errorState(NOT_DRAFT);
  return null;
}

function revalidateInvoice(id: string) {
  revalidatePath("/invoices");
  revalidatePath(`/invoices/${id}`);
}

// ---------------------------------------------------------------------------
// Create a draft (header + optional lines)
// ---------------------------------------------------------------------------
export async function createInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await drafterOrError();
  if (isState(ctx)) return ctx;
  const values = formValues(formData, [...INVOICE_HEADER_FIELDS, "lines"]);

  const header = invoiceHeaderSchema.safeParse(values);
  const lines = newInvoiceLinesSchema.safeParse(parseLinesJson(values.lines ?? ""));
  if (!header.success || !lines.success) {
    const fieldErrors = {
      ...(header.success ? {} : issuePathErrors(header.error)),
      ...(lines.success ? {} : issuePathErrors(lines.error, "lines")),
    };
    if (!lines.success && fieldErrors.lines === undefined && !Object.keys(fieldErrors).some((k) => k.startsWith("lines."))) {
      fieldErrors.lines = "The invoice lines could not be read. Please re-enter them.";
    }
    return errorState("Please correct the highlighted fields.", fieldErrors, values);
  }

  const db = await createClient();
  // Status, number, totals and drafted_by are set by the `invoices_guard` trigger.
  const { data: invoice, error } = await db
    .from("invoices")
    .insert({ company_id: ctx.company.id, ...toInvoiceColumns(header.data) })
    .select("id")
    .single();
  if (error || !invoice) return errorState(dbErrorMessage(error, "The invoice could not be saved."), undefined, values);

  if (lines.data.length > 0) {
    // One request = one statement: either every line is saved or none is.
    const rows = lines.data.map(
      (l, i) => ({ company_id: ctx.company.id, invoice_id: invoice.id, sort_order: (i + 1) * 10, ...toLineColumns(l) }) as unknown as ItemInsert,
    );
    const { error: lineError } = await db.from("invoice_items").insert(rows);
    if (lineError) {
      // Do not leave a half-saved draft behind.
      await db.from("invoices").delete().eq("id", invoice.id).eq("status", "draft");
      return errorState(dbErrorMessage(lineError, "The invoice lines could not be saved."), undefined, values);
    }
  }

  revalidatePath("/invoices");
  redirect(`/invoices/${invoice.id}?created=1`);
}

// ---------------------------------------------------------------------------
// Edit a draft's header
// ---------------------------------------------------------------------------
export async function updateInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await drafterOrError();
  if (isState(ctx)) return ctx;
  const invoiceId = formString(formData, "invoiceId");
  const values = formValues(formData, INVOICE_HEADER_FIELDS);
  const parsed = invoiceHeaderSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", issuePathErrors(parsed.error), values);

  const db = await createClient();
  const notDraft = await requireDraft(db, ctx.company.id, invoiceId);
  if (notDraft) return { ...notDraft, values };

  const { data, error } = await db
    .from("invoices")
    .update(toInvoiceColumns(parsed.data))
    .eq("company_id", ctx.company.id)
    .eq("id", invoiceId)
    .select("id");
  if (error) return errorState(dbErrorMessage(error, "The invoice could not be saved."), undefined, values);
  if (!data?.length) return errorState(DENIED, undefined, values);

  revalidateInvoice(invoiceId);
  return successState("Draft saved.");
}

// ---------------------------------------------------------------------------
// Lines (draft only)
// ---------------------------------------------------------------------------
export async function addInvoiceLineAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await drafterOrError();
  if (isState(ctx)) return ctx;
  const invoiceId = formString(formData, "invoiceId");
  const values = formValues(formData, INVOICE_LINE_FIELDS);
  const parsed = invoiceLineSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", issuePathErrors(parsed.error), values);

  const db = await createClient();
  const notDraft = await requireDraft(db, ctx.company.id, invoiceId);
  if (notDraft) return { ...notDraft, values };

  const { data: last } = await db
    .from("invoice_items")
    .select("sort_order")
    .eq("invoice_id", invoiceId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = {
    company_id: ctx.company.id,
    invoice_id: invoiceId,
    sort_order: (last?.sort_order ?? 0) + 10,
    ...toLineColumns(parsed.data),
  } as unknown as ItemInsert; // account_id is assigned by the invoice_items_guard trigger
  const { error } = await db.from("invoice_items").insert(row);
  if (error) return errorState(dbErrorMessage(error, "The line could not be added."), undefined, values);

  revalidateInvoice(invoiceId);
  return successState("Line added.");
}

export async function updateInvoiceLineAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await drafterOrError();
  if (isState(ctx)) return ctx;
  const invoiceId = formString(formData, "invoiceId");
  const lineId = formString(formData, "lineId");
  const values = formValues(formData, INVOICE_LINE_FIELDS);
  if (!UUID_RE.test(lineId)) return errorState("Line not found.", undefined, values);
  const parsed = invoiceLineSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", issuePathErrors(parsed.error), values);

  const db = await createClient();
  const notDraft = await requireDraft(db, ctx.company.id, invoiceId);
  if (notDraft) return { ...notDraft, values };

  const { data: existing } = await db.from("invoice_items").select("item_type").eq("id", lineId).eq("invoice_id", invoiceId).maybeSingle();
  if (!existing) return errorState("Line not found.", undefined, values);

  const patch: ItemUpdate = toLineColumns(parsed.data);
  // Switching service ↔ disbursement: let the trigger pick the matching ledger account again.
  if (existing.item_type !== parsed.data.itemType) patch.account_id = null as unknown as string;

  const { data, error } = await db.from("invoice_items").update(patch).eq("id", lineId).eq("invoice_id", invoiceId).select("id");
  if (error) return errorState(dbErrorMessage(error, "The line could not be saved."), undefined, values);
  if (!data?.length) return errorState(DENIED, undefined, values);

  revalidateInvoice(invoiceId);
  return successState("Line saved.");
}

export async function deleteInvoiceLineAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await drafterOrError();
  if (isState(ctx)) return ctx;
  const invoiceId = formString(formData, "invoiceId");
  const lineId = formString(formData, "lineId");
  if (!UUID_RE.test(lineId)) return errorState("Line not found.");

  const db = await createClient();
  const notDraft = await requireDraft(db, ctx.company.id, invoiceId);
  if (notDraft) return notDraft;

  const { data, error } = await db.from("invoice_items").delete().eq("id", lineId).eq("invoice_id", invoiceId).select("id");
  if (error) return errorState(dbErrorMessage(error, "The line could not be removed."));
  if (!data?.length) return errorState("Line not found.");

  revalidateInvoice(invoiceId);
  return successState("Line removed.");
}
