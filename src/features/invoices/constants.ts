import type { StatusTone } from "@/components/data/status-badge";

/**
 * Invoice vocabulary. Mirrors the CHECK lists in
 * `supabase/migrations/20261209100200_finance_documents.sql` and
 * `…100300_finance_tax_components.sql` (unit-tested in constants.test.ts).
 * The database owns numbering, totals and tax; the UI only displays them.
 */
export const INVOICE_STATUSES = ["draft", "pending_approval", "approved", "issued", "partially_paid", "paid", "voided"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Draft",
  pending_approval: "Pending approval",
  approved: "Approved",
  issued: "Issued",
  partially_paid: "Partially paid",
  paid: "Paid",
  voided: "Voided",
};

export const INVOICE_STATUS_TONES: Record<InvoiceStatus, StatusTone> = {
  draft: "neutral",
  pending_approval: "warning",
  approved: "info",
  issued: "info",
  partially_paid: "warning",
  paid: "success",
  voided: "danger",
};

/** Only drafts may be changed (enforced by the `invoices_guard` / `invoice_items_guard` triggers). */
export const EDITABLE_STATUS: InvoiceStatus = "draft";
export const isEditable = (status: string) => status === EDITABLE_STATUS;

export const ITEM_TYPES = ["service", "disbursement"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  service: "Service (revenue)",
  disbursement: "Disbursement (recoverable)",
};
export const ITEM_TYPE_SHORT: Record<ItemType, string> = { service: "Service", disbursement: "Disbursement" };

export const TAX_COMPONENTS = ["vat", "nhil", "getfund"] as const;
export type TaxComponent = (typeof TAX_COMPONENTS)[number];
export const TAX_COMPONENT_LABELS: Record<TaxComponent, string> = { vat: "VAT", nhil: "NHIL", getfund: "GETFund Levy" };

export function invoiceStatusLabel(status: string): string {
  return INVOICE_STATUS_LABELS[status as InvoiceStatus] ?? status;
}
export function invoiceStatusTone(status: string): StatusTone {
  return INVOICE_STATUS_TONES[status as InvoiceStatus] ?? "neutral";
}

/**
 * PostgREST returns `numeric(18,2)` as a JSON number; turn it back into the
 * canonical 2-dp decimal string used by `@/lib/money` for display.
 */
export function moneyString(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "0.00";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "0.00";
  return n.toFixed(2);
}

/** Drafts have no number until they are issued (assigned by `issue_invoice`). */
export function invoiceDisplayNumber(inv: { id: string; invoice_number: string | null }): string {
  return inv.invoice_number ?? `Draft ${inv.id.slice(0, 8).toUpperCase()}`;
}
