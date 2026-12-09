import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { COMPANY_A, E2E_PASSWORD, loadLocalEnv } from "./support";

loadLocalEnv();

/** A Supabase client signed in as an E2E user (anon key + RLS — exactly what that user's browser could do). */
export async function signedIn(user: { email: string }): Promise<SupabaseClient> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await db.auth.signInWithPassword({ email: user.email, password: E2E_PASSWORD });
  if (error) throw new Error(`sign in ${user.email}: ${error.message}`);
  return db;
}

/** Drafts an invoice with one service line through the API (RLS applies). */
export async function apiDraft(
  db: SupabaseClient,
  clientName: string,
  line: { description: string; quantity: number; unit_price: number; taxCode?: "STD" | "ZERO" | "EXEMPT" } = { description: "E2E Handling", quantity: 1, unit_price: 100 },
  currency: "GHS" | "USD" = "GHS",
): Promise<string> {
  const company = await db.from("companies").select("id").eq("name", COMPANY_A).single();
  const client = await db.from("clients").select("id").eq("name", clientName).single();
  if (company.error || client.error) throw new Error("lookup failed");
  const inv = await db.from("invoices").insert({ company_id: company.data.id, client_id: client.data.id, currency }).select("id").single();
  if (inv.error) throw new Error(`draft: ${inv.error.message}`);
  const { taxCode, ...rest } = line;
  let tax_code_id: string | null = null;
  if (taxCode) {
    const code = await db.from("tax_codes").select("id").eq("company_id", company.data.id).eq("code", taxCode).single();
    if (code.error) throw new Error(`tax code: ${code.error.message}`);
    tax_code_id = code.data.id;
  }
  const item = await db
    .from("invoice_items")
    .insert({ company_id: company.data.id, invoice_id: inv.data.id, item_type: "service", tax_code_id, ...rest });
  if (item.error) throw new Error(`line: ${item.error.message}`);
  return inv.data.id as string;
}

export async function rpcOrThrow(db: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
}

/** Drafts (accountant), approves and issues (administrator) a no-tax invoice; returns its id and number. */
export async function apiIssuedInvoice(
  accountant: SupabaseClient,
  admin: SupabaseClient,
  clientName: string,
  amount: number,
  currency: "GHS" | "USD" = "GHS",
  rate?: number,
): Promise<{ id: string; number: string }> {
  const id = await apiDraft(accountant, clientName, { description: `E2E Fee ${amount}`, quantity: 1, unit_price: amount }, currency);
  await rpcOrThrow(accountant, "submit_invoice", { p_invoice_id: id });
  await rpcOrThrow(admin, "approve_invoice", { p_invoice_id: id });
  const { data, error } = await admin.rpc("issue_invoice", { p_invoice_id: id, ...(rate ? { p_exchange_rate: rate } : {}) });
  if (error) throw new Error(`issue_invoice: ${error.message}`);
  return { id, number: data as string };
}
