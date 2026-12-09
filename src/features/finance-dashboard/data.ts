import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Shape returned by `public.finance_dashboard()` (amounts are stored values; *_base = GHS at each document's stored rate). */
export type CurrencyTotal = { currency: string; count: number; total: number; services?: number };
export type FinanceDashboard = {
  as_of: string;
  from: string;
  to: string;
  invoiced: { count: number; total_base: number; services_base: number; disbursements_base: number; tax_base: number; by_currency: CurrencyTotal[] };
  received: { count: number; total_base: number; by_currency: CurrencyTotal[]; by_method: { method: string; count: number; total_base: number }[] };
  receivables: {
    count: number;
    total_base: number;
    by_currency: CurrencyTotal[];
    ageing: { current: number; d1_30: number; d31_60: number; d61_90: number; d90_plus: number };
  };
  overdue: {
    count: number;
    total_base: number;
    items: { id: string; invoice_number: string; client_name: string; currency: string; balance_due: number; due_date: string; days_overdue: number }[];
  };
  expenses: {
    operating_base: number;
    operating_count: number;
    shipment_base: number;
    shipment_count: number;
    disbursement_base: number;
    disbursement_count: number;
    by_category: { category: string; kind: string; count: number; total_base: number }[];
  };
  shipments: {
    id: string;
    reference: string;
    direction: string;
    client_name: string;
    revenue_base: number;
    cost_base: number;
    disbursement_base: number;
    invoice_count: number;
  }[];
  recent: { kind: string; id: string; number: string; party: string; currency: string; amount: number; status: string; at: string }[];
};

/** Reads the dashboard; the database refuses anyone without finance.view for this company. */
export async function loadFinanceDashboard(db: Db, companyId: string, from: string, to: string): Promise<FinanceDashboard | null> {
  const { data, error } = await db.rpc("finance_dashboard", { p_company_id: companyId, p_from: from, p_to: to });
  if (error || !data) return null;
  return data as unknown as FinanceDashboard;
}
