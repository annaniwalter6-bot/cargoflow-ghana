import { z } from "zod";

import { CURRENCIES } from "@/lib/money";
import { optionalDate, optionalText, optionalUuid, requiredUuid, sanitizeSearch } from "@/features/shipments/schemas";

import { INVOICE_STATUSES, ITEM_TYPES, type InvoiceStatus } from "./constants";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Upper bounds that fit the database columns (quantity numeric(12,3), unit_price numeric(18,2)). */
export const MAX_QUANTITY = 999_999_999;
export const MAX_UNIT_PRICE = 9_999_999_999_999;
export const MAX_LINES = 100;

// ---------------------------------------------------------------------------
// Invoice header (client, shipment, currency, due date, notes)
// ---------------------------------------------------------------------------
export const invoiceHeaderSchema = z.object({
  clientId: requiredUuid("Choose a client"),
  shipmentId: optionalUuid,
  currency: z.enum(CURRENCIES, { message: "Choose GHS or USD" }),
  dueDate: optionalDate,
  notes: optionalText(2000, "Keep notes under 2,000 characters"),
});
export type InvoiceHeaderInput = z.infer<typeof invoiceHeaderSchema>;
export const INVOICE_HEADER_FIELDS = ["clientId", "shipmentId", "currency", "dueDate", "notes"] as const;

/** Only the columns the `authenticated` role may write (see the column grants on `invoices`). */
export function toInvoiceColumns(v: InvoiceHeaderInput) {
  return {
    client_id: v.clientId,
    shipment_id: v.shipmentId,
    currency: v.currency,
    due_date: v.dueDate,
    notes: v.notes,
  };
}

// ---------------------------------------------------------------------------
// Invoice lines
// ---------------------------------------------------------------------------
const quantity = z
  .string()
  .trim()
  .refine((v) => /^\d+(\.\d{1,3})?$/.test(v) && Number(v) > 0 && Number(v) <= MAX_QUANTITY, "Enter a quantity above 0 (up to 3 decimals)");

const unitPrice = z
  .string()
  .trim()
  .transform((v) => v.replace(/,/g, ""))
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) <= MAX_UNIT_PRICE, "Enter a price of 0 or more (up to 2 decimals)");

export const invoiceLineSchema = z
  .object({
    itemType: z.enum(ITEM_TYPES, { message: "Choose service or disbursement" }),
    description: z.string().trim().min(2, "Describe the line").max(300, "Keep the description under 300 characters"),
    quantity,
    unitPrice,
    taxCodeId: optionalUuid,
  })
  // Mirrors the `invoice_items_disbursement_untaxed` constraint so the user gets a clear message.
  .refine((v) => v.itemType === "service" || v.taxCodeId === null, {
    path: ["taxCodeId"],
    message: "Disbursements carry no tax",
  });
export type InvoiceLineInput = z.infer<typeof invoiceLineSchema>;
export const INVOICE_LINE_FIELDS = ["itemType", "description", "quantity", "unitPrice", "taxCodeId"] as const;

/**
 * Columns for an insert/update of `invoice_items`. Amount, tax amount, the tax
 * breakdown and the ledger account are filled in by database triggers.
 */
export function toLineColumns(v: InvoiceLineInput) {
  return {
    item_type: v.itemType,
    description: v.description,
    quantity: Number(v.quantity),
    unit_price: Number(v.unitPrice),
    tax_code_id: v.taxCodeId,
  };
}

/** Lines submitted with a new invoice (JSON in a hidden field). */
export const newInvoiceLinesSchema = z.array(invoiceLineSchema).max(MAX_LINES, `An invoice can have at most ${MAX_LINES} lines`);

/** Parses the hidden `lines` JSON field; malformed input becomes an empty list of raw rows that fail validation. */
export function parseLinesJson(raw: string): unknown {
  if (!raw) return [];
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Zod issues → "path.to.field" → first message (supports nested line errors like "lines.1.quantity"). */
export function issuePathErrors(error: z.ZodError, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = [prefix, ...issue.path.map(String)].filter(Boolean).join(".");
    if (key && !(key in out)) out[key] = issue.message;
  }
  return out;
}

// ---------------------------------------------------------------------------
// List filters (URL → validated options)
// ---------------------------------------------------------------------------
export const INVOICES_PAGE_SIZE = 25;
export const INVOICE_SORT_KEYS = ["created_at", "invoice_number", "issue_date", "due_date", "total", "balance_due"] as const;
export type InvoiceSortKey = (typeof INVOICE_SORT_KEYS)[number];
export const DATE_BASES = ["created", "issue", "due"] as const;
export type DateBasis = (typeof DATE_BASES)[number];
export const DATE_BASIS_LABELS: Record<DateBasis, string> = { created: "Created", issue: "Issue date", due: "Due date" };
export const DATE_BASIS_COLUMN: Record<DateBasis, "created_at" | "issue_date" | "due_date"> = {
  created: "created_at",
  issue: "issue_date",
  due: "due_date",
};

export interface InvoiceListParams {
  q: string;
  status: InvoiceStatus | "";
  clientId: string;
  basis: DateBasis;
  from: string;
  to: string;
  sort: InvoiceSortKey;
  dir: "asc" | "desc";
  page: number;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const validDate = (v: string) => (DATE_RE.test(v) && !Number.isNaN(Date.parse(v)) ? v : "");

export function parseInvoiceListParams(sp: Record<string, string | string[] | undefined>): InvoiceListParams {
  const status = first(sp.status);
  const clientId = first(sp.client);
  const basis = first(sp.basis);
  const sort = first(sp.sort);
  const page = Number.parseInt(first(sp.page), 10);
  let from = validDate(first(sp.from));
  let to = validDate(first(sp.to));
  if (from && to && from > to) [from, to] = [to, from];
  return {
    q: sanitizeSearch(first(sp.q)),
    status: (INVOICE_STATUSES as readonly string[]).includes(status) ? (status as InvoiceStatus) : "",
    clientId: UUID_RE.test(clientId) ? clientId : "",
    basis: (DATE_BASES as readonly string[]).includes(basis) ? (basis as DateBasis) : "created",
    from,
    to,
    sort: (INVOICE_SORT_KEYS as readonly string[]).includes(sort) ? (sort as InvoiceSortKey) : "created_at",
    dir: first(sp.dir) === "asc" ? "asc" : "desc",
    page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

export function invoiceListHref(p: Partial<InvoiceListParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.status) sp.set("status", p.status);
  if (p.clientId) sp.set("client", p.clientId);
  if ((p.from || p.to) && p.basis && p.basis !== "created") sp.set("basis", p.basis);
  if (p.from) sp.set("from", p.from);
  if (p.to) sp.set("to", p.to);
  if (p.sort && p.sort !== "created_at") sp.set("sort", p.sort);
  if (p.dir === "asc") sp.set("dir", "asc");
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const s = sp.toString();
  return s ? `/invoices?${s}` : "/invoices";
}

/** Inclusive upper bound for a timestamp column filtered by a calendar date (Ghana is UTC+0). */
export function endOfDayIso(date: string): string {
  return `${date}T23:59:59.999Z`;
}

// ---------------------------------------------------------------------------
// Approval workflow inputs (the rules themselves live in the database RPCs)
// ---------------------------------------------------------------------------
export const rejectInvoiceSchema = z.object({
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(500, "Keep the reason under 500 characters"),
});

export const issueInvoiceSchema = z.object({
  issueDate: optionalDate,
  exchangeRate: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || (/^\d+(\.\d{1,6})?$/.test(v) && Number(v) > 0 && Number(v) < 1_000_000), "Enter a rate above 0 (up to 6 decimals)"),
});
export type IssueInvoiceInput = z.infer<typeof issueInvoiceSchema>;
