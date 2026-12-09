import "server-only";

import type { createClient } from "@/lib/supabase/server";

import type { InvoiceAuditRow } from "./history";

type Db = Awaited<ReturnType<typeof createClient>>;
export type Option = { value: string; label: string };

/** Shipment choice for the invoice form; `clientId` lets the form show only the chosen client's shipments. */
export type ShipmentOption = Option & { clientId: string };

/** Active tax codes (STD / ZERO / EXEMPT, seeded per company). Readable with invoices.view or finance.view. */
export async function taxCodeOptions(db: Db, companyId: string, includeId?: string | null): Promise<Option[]> {
  const { data } = await db
    .from("tax_codes")
    .select("id, code, name, is_active")
    .eq("company_id", companyId);
  const order: Record<string, number> = { STD: 0, ZERO: 1, EXEMPT: 2 };
  const rank = (code: string) => order[code] ?? 3;
  return (data ?? [])
    .filter((c) => c.is_active || c.id === includeId)
    .sort((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code))
    .map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }));
}

/**
 * Shipments that can be linked to an invoice (RLS-scoped; finance roles hold
 * shipments.view). Cancelled shipments are left out unless already linked.
 */
export async function shipmentOptions(db: Db, companyId: string, includeId?: string | null): Promise<ShipmentOption[]> {
  const { data } = await db
    .from("shipments")
    .select("id, reference, client_id, status, commodity")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(1000);
  return (data ?? [])
    .filter((s) => s.status !== "cancelled" || s.id === includeId)
    .map((s) => ({ value: s.id, clientId: s.client_id, label: `${s.reference} · ${s.commodity}`.slice(0, 90) }));
}

export type InvoiceLine = {
  id: string;
  item_type: string;
  description: string;
  quantity: number;
  unit_price: number;
  amount: number | null;
  tax_code_id: string | null;
  tax_amount: number;
  tax_date: string | null;
  sort_order: number;
  created_at: string;
};

export type InvoiceTaxRow = { item_id: string; component: string; rate: number; amount: number };

export type InvoiceRecord = {
  id: string;
  invoice_number: string | null;
  status: string;
  currency: string;
  client_id: string;
  shipment_id: string | null;
  issue_date: string | null;
  due_date: string | null;
  notes: string | null;
  subtotal_services: number;
  subtotal_disbursements: number;
  tax_total: number;
  total: number;
  amount_paid: number;
  balance_due: number | null;
  drafted_by: string | null;
  submitted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  issued_by: string | null;
  issued_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  clients: { name: string; client_code: string | null; email: string | null; phone: string | null; address: string | null; tin: string | null } | null;
  shipments: { reference: string; commodity: string; direction: string } | null;
};

export type InvoiceBundle = {
  invoice: InvoiceRecord;
  lines: InvoiceLine[];
  taxes: InvoiceTaxRow[];
  taxCodes: Record<string, { code: string; name: string }>;
};

/**
 * Loads an invoice with its lines, the database-computed tax breakdown and the
 * tax code names. Returns null when the row is not visible (RLS) or missing.
 */
export async function loadInvoice(db: Db, companyId: string, id: string): Promise<InvoiceBundle | null> {
  const { data: invoice } = await db
    .from("invoices")
    .select(
      "id, invoice_number, status, currency, client_id, shipment_id, issue_date, due_date, notes, subtotal_services, subtotal_disbursements, tax_total, total, amount_paid, balance_due, drafted_by, submitted_at, approved_by, approved_at, issued_by, issued_at, rejection_reason, created_at, updated_at, clients(name, client_code, email, phone, address, tin), shipments(reference, commodity, direction)",
    )
    .eq("company_id", companyId)
    .eq("id", id)
    .maybeSingle();
  if (!invoice) return null;

  const { data: lines } = await db
    .from("invoice_items")
    .select("id, item_type, description, quantity, unit_price, amount, tax_code_id, tax_amount, tax_date, sort_order, created_at")
    .eq("invoice_id", id)
    .order("sort_order")
    .order("created_at");
  const lineRows = (lines ?? []) as InvoiceLine[];
  const ids = lineRows.map((l) => l.id);

  const [{ data: taxes }, { data: codes }] = await Promise.all([
    ids.length
      ? db.from("invoice_item_taxes").select("item_id, component, rate, amount").in("item_id", ids)
      : Promise.resolve({ data: [] as InvoiceTaxRow[] }),
    db.from("tax_codes").select("id, code, name").eq("company_id", companyId),
  ]);

  return {
    invoice: invoice as unknown as InvoiceRecord,
    lines: lineRows,
    taxes: (taxes ?? []) as InvoiceTaxRow[],
    taxCodes: Object.fromEntries((codes ?? []).map((c) => [c.id, { code: c.code, name: c.name }])),
  };
}

/**
 * Workflow history for one invoice from the audit log (financial audit rows are
 * readable with finance.view). Returns null when the log is not readable.
 */
export async function loadInvoiceHistory(db: Db, companyId: string, invoiceId: string): Promise<InvoiceAuditRow[] | null> {
  const { data, error } = await db
    .from("audit_logs")
    .select(
      "action, actor_id, created_at, old_status:old_data->>status, new_status:new_data->>status, rejection_reason:new_data->>rejection_reason, invoice_number:new_data->>invoice_number",
    )
    .eq("company_id", companyId)
    .eq("entity_type", "invoices")
    .eq("entity_id", invoiceId)
    .in("action", ["invoices.insert", "invoices.update"])
    .order("created_at")
    .order("id")
    .limit(500);
  if (error) return null;
  return (data ?? []) as unknown as InvoiceAuditRow[];
}

export type QueueRow = {
  id: string;
  invoice_number: string | null;
  status: string;
  currency: string;
  total: number;
  drafted_by: string | null;
  submitted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  clients: { name: string } | null;
  shipments: { reference: string } | null;
};

/** Invoices in the approval pipeline: pending approval and approved-not-yet-issued (oldest first). */
export async function approvalQueue(db: Db, companyId: string) {
  const { data, error } = await db
    .from("invoices")
    .select("id, invoice_number, status, currency, total, drafted_by, submitted_at, approved_by, approved_at, created_at, clients(name), shipments(reference)")
    .eq("company_id", companyId)
    .in("status", ["pending_approval", "approved"])
    .order("submitted_at", { ascending: true, nullsFirst: false })
    .limit(500);
  const rows = (data ?? []) as unknown as QueueRow[];
  return {
    error: Boolean(error),
    pending: rows.filter((r) => r.status === "pending_approval"),
    approved: rows.filter((r) => r.status === "approved"),
  };
}
