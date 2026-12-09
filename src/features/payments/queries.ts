import "server-only";

import { moneyString } from "@/features/invoices/constants";
import type { createClient } from "@/lib/supabase/server";
import { addMoney, subtractMoney } from "@/lib/money";

import { PAYABLE_INVOICE_STATUSES } from "./constants";

type Db = Awaited<ReturnType<typeof createClient>>;

export type DepositAccount = { value: string; label: string; systemKey: string | null };

/**
 * Accounts a receipt can be deposited to: active asset accounts other than
 * receivables and recoverable disbursements (the rule `require_cash_account` enforces).
 */
export async function depositAccounts(db: Db, companyId: string): Promise<DepositAccount[]> {
  const { data } = await db
    .from("ledger_accounts")
    .select("id, code, name, system_key, account_type, is_active")
    .eq("company_id", companyId)
    .eq("account_type", "asset")
    .eq("is_active", true)
    .order("code");
  return (data ?? [])
    .filter((a) => a.system_key !== "accounts_receivable" && a.system_key !== "disbursements_recoverable")
    .map((a) => ({ value: a.id, label: `${a.code} · ${a.name}`, systemKey: a.system_key }));
}

export type PayableInvoice = {
  id: string;
  invoiceNumber: string;
  clientId: string;
  currency: string;
  issueDate: string | null;
  dueDate: string | null;
  total: string;
  amountPaid: string;
  balanceDue: string;
  status: string;
  shipmentReference: string | null;
};

/** Issued, not fully paid invoices with their database-computed balance (oldest due first). */
export async function payableInvoices(db: Db, companyId: string, clientId?: string): Promise<PayableInvoice[]> {
  let q = db
    .from("invoices")
    .select("id, invoice_number, client_id, currency, issue_date, due_date, total, amount_paid, balance_due, status, shipments(reference)")
    .eq("company_id", companyId)
    .in("status", [...PAYABLE_INVOICE_STATUSES])
    .gt("balance_due", 0)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("invoice_number")
    .limit(1000);
  if (clientId) q = q.eq("client_id", clientId);
  const { data } = await q;
  return ((data ?? []) as unknown as {
    id: string;
    invoice_number: string | null;
    client_id: string;
    currency: string;
    issue_date: string | null;
    due_date: string | null;
    total: number;
    amount_paid: number;
    balance_due: number | null;
    status: string;
    shipments: { reference: string } | null;
  }[]).map((i) => ({
    id: i.id,
    invoiceNumber: i.invoice_number ?? "",
    clientId: i.client_id,
    currency: i.currency,
    issueDate: i.issue_date,
    dueDate: i.due_date,
    total: moneyString(i.total),
    amountPaid: moneyString(i.amount_paid),
    balanceDue: moneyString(i.balance_due),
    status: i.status,
    shipmentReference: i.shipments?.reference ?? null,
  }));
}

export type PaymentAllocationRow = {
  id: string;
  invoice_id: string;
  amount: number;
  created_at: string;
  reversed_at: string | null;
  fx_journal_entry_id: string | null;
  invoices: { invoice_number: string | null; total: number; amount_paid: number; balance_due: number | null; status: string; currency: string } | null;
};

export type PaymentRecord = {
  id: string;
  receipt_number: string;
  client_id: string;
  received_on: string;
  amount: number;
  currency: string;
  exchange_rate: number | null;
  method: string;
  reference: string | null;
  notes: string | null;
  status: string;
  deposit_account_id: string;
  created_by: string | null;
  created_at: string;
  reversed_at: string | null;
  reversed_by: string | null;
  reversal_reason: string | null;
  clients: { name: string; client_code: string | null; email: string | null; phone: string | null; address: string | null; tin: string | null } | null;
  ledger_accounts: { code: string; name: string } | null;
};

export type PaymentBundle = {
  payment: PaymentRecord;
  allocations: PaymentAllocationRow[];
  /** Sum of active allocations and what is left as client credit (payment amount − allocated). */
  allocated: string;
  unallocated: string;
};

export async function loadPayment(db: Db, companyId: string, id: string): Promise<PaymentBundle | null> {
  const { data: payment } = await db
    .from("client_payments")
    .select(
      "id, receipt_number, client_id, received_on, amount, currency, exchange_rate, method, reference, notes, status, deposit_account_id, created_by, created_at, reversed_at, reversed_by, reversal_reason, clients(name, client_code, email, phone, address, tin), ledger_accounts!client_payments_deposit_account_id_company_id_fkey(code, name)",
    )
    .eq("company_id", companyId)
    .eq("id", id)
    .maybeSingle();
  if (!payment) return null;
  const { data: allocations } = await db
    .from("payment_allocations")
    .select("id, invoice_id, amount, created_at, reversed_at, fx_journal_entry_id, invoices(invoice_number, total, amount_paid, balance_due, status, currency)")
    .eq("payment_id", id)
    .order("created_at");
  const rows = (allocations ?? []) as unknown as PaymentAllocationRow[];
  const record = payment as unknown as PaymentRecord;
  const allocated = addMoney("0.00", ...rows.filter((a) => !a.reversed_at).map((a) => moneyString(a.amount)));
  const unallocated = record.status === "recorded" ? subtractMoney(moneyString(record.amount), allocated) : "0.00";
  return { payment: record, allocations: rows, allocated, unallocated };
}

export type InvoicePaymentRow = {
  id: string;
  amount: number;
  created_at: string;
  reversed_at: string | null;
  client_payments: { id: string; receipt_number: string; received_on: string; method: string; reference: string | null; status: string } | null;
};

/** Payment history of one invoice (allocations, including reversed ones). Needs finance.view. */
export async function invoicePayments(db: Db, invoiceId: string): Promise<InvoicePaymentRow[] | null> {
  const { data, error } = await db
    .from("payment_allocations")
    .select("id, amount, created_at, reversed_at, client_payments(id, receipt_number, received_on, method, reference, status)")
    .eq("invoice_id", invoiceId)
    .order("created_at");
  if (error) return null;
  return (data ?? []) as unknown as InvoicePaymentRow[];
}
