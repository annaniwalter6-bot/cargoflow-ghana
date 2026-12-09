import { readFile } from "node:fs/promises";

import { expect, test, type SupabaseClientLike } from "./portal-fixtures";
import { storageStatePath } from "./support";

/**
 * Phase 4, Task 5 — client portal invoices. The portal user is linked to
 * CLIENT_ALPHA only. Each test builds its own invoices through the staff
 * workflow, then checks what the client can and cannot reach.
 */

test.describe("client portal invoices", () => {
  test("lists only the client's issued invoices, with shipment, dates, totals, paid and outstanding", async ({ page, isMobile, finance }) => {
    test.skip(isMobile, "creates data; run once");
    const f = await finance();

    await page.goto("/portal/invoices");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Invoices");
    const card = page.getByTestId("portal-invoice").filter({ hasText: f.issued.number });
    await expect(card).toBeVisible();
    await expect(card).toContainText(f.shipmentReference);
    await expect(card.getByTestId("portal-invoice-status")).toHaveText(/Part-paid|Overdue/);
    await expect(card).toContainText("120.00"); // total incl. VAT/NHIL/GETFund
    await expect(card).toContainText("40.00"); // paid
    await expect(card.getByTestId("portal-invoice-balance")).toContainText("80.00");

    // Never: drafts, pending approval, approved-but-unissued, other clients.
    for (const id of [f.draftId, f.pendingId, f.approvedId, f.other.id]) {
      await expect(page.locator(`a[href="/portal/invoices/${id}"]`)).toHaveCount(0);
    }
    await expect(page.getByText(f.other.number)).toHaveCount(0);

    // Search and filter (server-side GET form).
    await page.getByLabel("Search").fill(f.issued.number);
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(new RegExp(`q=${f.issued.number}`));
    await expect(page.getByTestId("portal-invoice")).toHaveCount(1);
    await page.goto(`/portal/invoices?q=${f.issued.number}&status=paid`);
    await expect(page.getByText("No invoices match these filters")).toBeVisible();
    await page.goto(`/portal/invoices?q=${encodeURIComponent(f.shipmentReference)}`);
    await expect(card).toBeVisible();
  });

  test("opens an invoice with lines, tax, totals and payment history, and downloads its PDF — without internal comments", async ({ page, isMobile, finance }) => {
    test.skip(isMobile, "creates data; run once");
    const f = await finance();

    await page.goto(`/portal/invoices/${f.issued.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(f.issued.number);
    await expect(page.getByTestId("invoice-line")).toHaveCount(1);
    await expect(page.getByTestId("tax-vat")).toContainText("15.00");
    await expect(page.getByTestId("grand-total")).toContainText("120.00");
    await expect(page.getByTestId("amount-paid")).toContainText("40.00");
    await expect(page.getByTestId("portal-detail-balance")).toContainText("80.00");
    const payment = page.getByTestId("portal-invoice-payment");
    await expect(payment).toHaveCount(1);
    await expect(payment).toContainText(f.receipt);
    await expect(payment).toContainText("40.00");
    await expect(page.getByText(f.internalComment)).toHaveCount(0);

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download PDF" }).click()]);
    expect(download.suggestedFilename()).toBe(`${f.issued.number}.pdf`);
    const pdf = (await readFile((await download.path())!)).toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("(TAX INVOICE)");
    expect(pdf).toContain(`(${f.issued.number})`);
    expect(pdf).toContain(`(${f.shipmentReference})`);
    expect(pdf).not.toContain(f.internalComment);

    await page.goto("/portal/payments");
    await expect(page.getByTestId("portal-payment").filter({ hasText: f.receipt })).toContainText(f.issued.number);
  });

  test("other clients' invoices, drafts and unissued invoices are not found — pages and PDFs", async ({ page, isMobile, finance }) => {
    test.skip(isMobile, "creates data; run once");
    const f = await finance();
    for (const id of [f.draftId, f.pendingId, f.approvedId, f.other.id]) {
      const res = await page.goto(`/portal/invoices/${id}`);
      expect(res?.status(), id).toBe(404);
      const pdf = await page.request.get(`/api/portal/invoices/${id}/pdf`);
      expect(pdf.status(), id).toBe(404);
    }
    expect((await page.request.get("/api/portal/invoices/not-a-uuid/pdf")).status()).toBe(404);
  });

  test("database isolation: only client-safe functions, no internal finance data", async ({ isMobile, finance, portalDb }) => {
    test.skip(isMobile, "creates data; run once");
    const f = await finance();
    const db: SupabaseClientLike = await portalDb();

    const list = await db.rpc("portal_list_invoices");
    expect(list.error).toBeNull();
    const rows = list.data as Record<string, unknown>[];
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(f.issued.id);
    for (const id of [f.draftId, f.pendingId, f.approvedId, f.other.id]) expect(ids).not.toContain(id);
    for (const r of rows) {
      expect(["issued", "partially_paid", "paid", "voided"]).toContain(r.status);
      for (const key of ["rejection_reason", "drafted_by", "approved_by", "issued_by", "exchange_rate", "journal_entry_id"]) expect(r).not.toHaveProperty(key);
    }
    for (const id of [f.draftId, f.pendingId, f.approvedId, f.other.id]) {
      const one = await db.rpc("portal_get_invoice", { p_invoice_id: id });
      expect(one.data, id).toEqual([]);
      const lines = await db.rpc("portal_invoice_lines", { p_invoice_id: id });
      expect(lines.data, id).toEqual([]);
      const pays = await db.rpc("portal_invoice_payments", { p_invoice_id: id });
      expect(pays.data, id).toEqual([]);
    }
    const receipts = await db.rpc("portal_list_payments");
    expect((receipts.data as { receipt_number: string }[]).map((r) => r.receipt_number)).not.toContain(f.otherReceipt);

    // No direct access to finance tables, internal accounting or approval comments.
    for (const table of ["invoices", "invoice_items", "client_payments", "payment_allocations", "expenses", "supplier_payments", "journal_entries", "ledger_accounts"]) {
      const { data, error } = await db.from(table).select("*").limit(5);
      expect(error === null ? data : [], table).toEqual([]);
    }
    const audit = await db.from("audit_logs").select("id").eq("entity_type", "invoices").limit(5);
    expect(audit.data ?? []).toEqual([]);
  });

  test("overview shows the invoice summary and existing portal content", async ({ page }) => {
    await page.goto("/portal");
    await expect(page.getByTestId("portal-invoice-summary")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your shipments" })).toBeVisible();
    await page.getByRole("navigation", { name: "Client portal" }).getByRole("link", { name: "Invoices" }).click();
    await expect(page).toHaveURL(/\/portal\/invoices$/);
  });
});

test.describe("staff and portal separation", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("staff cannot use the portal invoice pages or PDFs", async ({ page, isMobile, finance }) => {
    test.skip(isMobile, "creates data; run once");
    const f = await finance();
    await page.goto("/portal/invoices");
    await expect(page).toHaveURL(/\/dashboard/);
    expect((await page.request.get(`/api/portal/invoices/${f.issued.id}/pdf`)).status()).toBe(404);
  });
});
