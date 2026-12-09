import { test as base, expect } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

import { apiDraft, apiIssuedInvoice, rpcOrThrow, signedIn } from "./finance-helpers";
import { CLIENT_ALPHA, CLIENT_BETA, COMPANY_A, SEEDED_IMPORT_COMMODITY, USERS, storageStatePath } from "./support";

export type SupabaseClientLike = SupabaseClient;

export type PortalFinanceData = {
  issued: { id: string; number: string };
  shipmentReference: string;
  internalComment: string;
  receipt: string;
  draftId: string;
  pendingId: string;
  approvedId: string;
  other: { id: string; number: string };
  otherReceipt: string;
};

async function recordPayment(db: SupabaseClient, clientName: string, invoiceId: string, amount: number): Promise<string> {
  const company = await db.from("companies").select("id").eq("name", COMPANY_A).single();
  const client = await db.from("clients").select("id").eq("name", clientName).single();
  const account = await db.from("ledger_accounts").select("id").eq("company_id", company.data!.id).eq("system_key", "bank_ghs").single();
  const { data, error } = await db.rpc("record_client_payment", {
    p_company_id: company.data!.id,
    p_client_id: client.data!.id,
    p_received_on: new Date().toISOString().slice(0, 10),
    p_amount: amount,
    p_currency: "GHS",
    p_method: "bank_transfer",
    p_deposit_account_id: account.data!.id,
    p_submission_id: crypto.randomUUID(),
    p_reference: `E2E-PORTAL-${Date.now()}`,
    p_allocations: [{ invoice_id: invoiceId, amount }],
  });
  if (error) throw new Error(`record_client_payment: ${error.message}`);
  const receipt = await db.from("client_payments").select("receipt_number").eq("id", data as string).single();
  return receipt.data!.receipt_number as string;
}

/**
 * Portal tests run as the portal user (linked to CLIENT_ALPHA). `finance()`
 * builds invoices through the real staff workflow (accountant drafts, admin
 * approves and issues) and `portalDb()` is the portal user's own API client.
 */
export const test = base.extend<{
  finance: () => Promise<PortalFinanceData>;
  portalDb: () => Promise<SupabaseClient>;
}>({
  storageState: storageStatePath("client"),
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take their dependencies as the first argument
  finance: async ({}, use) => {
    await use(async () => {
      const accountant = await signedIn(USERS.accountant);
      const admin = await signedIn(USERS.admin);
      const internalComment = `E2E-INTERNAL-${Date.now()}`;

      const shipment = await accountant
        .from("shipments")
        .select("id, reference")
        .eq("commodity", SEEDED_IMPORT_COMMODITY)
        .order("created_at")
        .limit(1)
        .single();
      if (shipment.error) throw new Error(`shipment: ${shipment.error.message}`);

      // Issued invoice for the portal client: 100 + 20% tax = 120, rejected once with an internal comment.
      const issuedId = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Portal clearance", quantity: 1, unit_price: 100, taxCode: "STD" });
      const link = await accountant.from("invoices").update({ shipment_id: shipment.data.id }).eq("id", issuedId).select("id");
      if (link.error) throw new Error(`link shipment: ${link.error.message}`);
      await rpcOrThrow(accountant, "submit_invoice", { p_invoice_id: issuedId });
      await rpcOrThrow(admin, "reject_invoice", { p_invoice_id: issuedId, p_reason: internalComment });
      await rpcOrThrow(accountant, "submit_invoice", { p_invoice_id: issuedId });
      await rpcOrThrow(admin, "approve_invoice", { p_invoice_id: issuedId });
      const issue = await admin.rpc("issue_invoice", { p_invoice_id: issuedId });
      if (issue.error) throw new Error(`issue: ${issue.error.message}`);
      const receipt = await recordPayment(accountant, CLIENT_ALPHA, issuedId, 40);

      // Not visible to the client: draft, pending approval, approved but not issued.
      const draftId = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Portal draft", quantity: 1, unit_price: 10 });
      const pendingId = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Portal pending", quantity: 1, unit_price: 10 });
      await rpcOrThrow(accountant, "submit_invoice", { p_invoice_id: pendingId });
      const approvedId = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Portal approved", quantity: 1, unit_price: 10 });
      await rpcOrThrow(accountant, "submit_invoice", { p_invoice_id: approvedId });
      await rpcOrThrow(admin, "approve_invoice", { p_invoice_id: approvedId });

      // Another client's issued and paid invoice.
      const other = await apiIssuedInvoice(accountant, admin, CLIENT_BETA, 70);
      const otherReceipt = await recordPayment(accountant, CLIENT_BETA, other.id, 70);

      return {
        issued: { id: issuedId, number: issue.data as string },
        shipmentReference: shipment.data.reference as string,
        internalComment,
        receipt,
        draftId,
        pendingId,
        approvedId,
        other,
        otherReceipt,
      };
    });
  },
  // eslint-disable-next-line no-empty-pattern -- see above
  portalDb: async ({}, use) => {
    await use(() => signedIn(USERS.client));
  },
});

export { expect };
