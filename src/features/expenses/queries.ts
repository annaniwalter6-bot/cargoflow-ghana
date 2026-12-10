import "server-only";

import { depositAccounts, type DepositAccount } from "@/features/payments/queries";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type Option = { value: string; label: string };
export type CategoryOption = Option & { disbursement: boolean };

export interface ExpenseFormOptions {
  categories: CategoryOption[];
  suppliers: Option[];
  accounts: DepositAccount[];
}

/** Choices for the expense form (finance roles only; RLS returns nothing to others). */
export async function expenseFormOptions(db: Db, companyId: string): Promise<ExpenseFormOptions> {
  const [cats, sups, accounts] = await Promise.all([
    db.from("expense_categories").select("id, name, is_disbursement_default").eq("company_id", companyId).eq("is_active", true).order("name"),
    db.from("suppliers").select("id, name").eq("company_id", companyId).eq("is_active", true).order("name").limit(500),
    depositAccounts(db, companyId),
  ]);
  return {
    categories: (cats.data ?? []).map((c) => ({ value: c.id, label: c.name, disbursement: c.is_disbursement_default })),
    suppliers: (sups.data ?? []).map((s) => ({ value: s.id, label: s.name })),
    accounts,
  };
}
