import "server-only";

import type { InvoiceBundle } from "@/features/invoices/queries";
import type { PdfCompany } from "@/features/invoices/pdf";
import type { createClient } from "@/lib/supabase/server";

import type { PortalInvoice } from "./types";

export type { PortalInvoice };

/**
 * Client portal invoice data. Everything comes from the client-safe
 * `portal_*` database functions, which return only the signed-in client's
 * issued invoices and no internal columns. Portal users have no direct access
 * to the finance tables.
 */

type Db = Awaited<ReturnType<typeof createClient>>;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


export async function listPortalInvoices(db: Db): Promise<{ rows: PortalInvoice[]; error: boolean }> {
  const { data, error } = await db.rpc("portal_list_invoices");
  return { rows: (data ?? []) as unknown as PortalInvoice[], error: Boolean(error) };
}

export type PortalPayment = {
  receipt_number: string;
  received_on: string;
  method: string;
  reference: string | null;
  amount: number;
  reversed: boolean;
};

export type PortalInvoiceDetail = {
  bundle: InvoiceBundle;
  company: PdfCompany;
  payments: PortalPayment[];
};

/** Loads one of the client's issued invoices, shaped like the staff bundle so the same views and PDF are reused. */
export async function loadPortalInvoice(db: Db, id: string): Promise<PortalInvoiceDetail | null> {
  if (!UUID_RE.test(id)) return null;
  const { data: head } = await db.rpc("portal_get_invoice", { p_invoice_id: id });
  const h = (head ?? [])[0];
  if (!h) return null;
  const [{ data: lines }, { data: taxes }, { data: payments }] = await Promise.all([
    db.rpc("portal_invoice_lines", { p_invoice_id: id }),
    db.rpc("portal_invoice_taxes", { p_invoice_id: id }),
    db.rpc("portal_invoice_payments", { p_invoice_id: id }),
  ]);
  const lineRows = lines ?? [];
  const taxCodes: InvoiceBundle["taxCodes"] = {};
  for (const l of lineRows) if (l.tax_code) taxCodes[l.tax_code] = { code: l.tax_code, name: l.tax_name };

  const bundle: InvoiceBundle = {
    invoice: {
      id: h.id,
      invoice_number: h.invoice_number,
      status: h.status,
      currency: h.currency,
      client_id: h.client_id,
      shipment_id: null,
      issue_date: h.issue_date,
      due_date: h.due_date,
      notes: h.notes,
      subtotal_services: h.subtotal_services,
      subtotal_disbursements: h.subtotal_disbursements,
      tax_total: h.tax_total,
      total: h.total,
      amount_paid: h.amount_paid,
      balance_due: h.balance_due,
      drafted_by: null,
      submitted_at: null,
      approved_by: null,
      approved_at: null,
      issued_by: null,
      issued_at: null,
      rejection_reason: null,
      created_at: "",
      updated_at: "",
      clients: { name: h.client_name, client_code: h.client_code, email: h.client_email, phone: h.client_phone, address: h.client_address, tin: h.client_tin },
      shipments: h.shipment_reference ? { reference: h.shipment_reference, commodity: h.shipment_commodity, direction: h.shipment_direction } : null,
    },
    lines: lineRows.map((l) => ({
      id: l.id,
      item_type: l.item_type,
      description: l.description,
      quantity: l.quantity,
      unit_price: l.unit_price,
      amount: l.amount,
      tax_code_id: l.tax_code ?? null,
      tax_amount: l.tax_amount,
      tax_date: null,
      sort_order: l.sort_order,
      created_at: "",
    })),
    taxes: (taxes ?? []).map((t) => ({ item_id: t.item_id, component: t.component, rate: t.rate, amount: t.amount })),
    taxCodes,
  };
  const company: PdfCompany = {
    name: h.company_name,
    legal_name: h.company_legal_name,
    address: h.company_address,
    phone: h.company_phone,
    email: h.company_email,
    tin: h.company_tin,
  };
  return { bundle, company, payments: (payments ?? []) as unknown as PortalPayment[] };
}

export type PortalReceipt = {
  receipt_number: string;
  client_name: string;
  received_on: string;
  method: string;
  reference: string | null;
  amount: number;
  currency: string;
  status: string;
  applied_to: string | null;
};

export async function listPortalPayments(db: Db): Promise<{ rows: PortalReceipt[]; error: boolean }> {
  const { data, error } = await db.rpc("portal_list_payments");
  return { rows: (data ?? []) as unknown as PortalReceipt[], error: Boolean(error) };
}
