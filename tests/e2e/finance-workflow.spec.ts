import { readFile } from "node:fs/promises";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { apiDraft, signedIn } from "./finance-helpers";
import { CLIENT_ALPHA, COMPANY_A, USERS, gotoSettled, settle, storageStatePath } from "./support";

/**
 * Phase 4, Task 6 — end-to-end validation of the finance workflow through the
 * real screens: draft → submit → reject → resubmit → approve → issue → PDF →
 * partial payment → receipt → expenses → balances and dashboard → client
 * portal visibility → audit history. Plus dashboard security.
 */

const ACCESS_DENIED = "You do not have permission to view this page";
const ALPHA_LABEL = `${CLIENT_ALPHA} (E2E-ALPHA)`;
const today = () => new Date().toISOString().slice(0, 10);

async function pageAs(browser: Browser, baseURL: string | undefined, user: "admin" | "client"): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(user), baseURL });
  return context.newPage();
}

async function companyId(): Promise<string> {
  const db = await signedIn(USERS.accountant);
  const { data } = await db.from("companies").select("id").eq("name", COMPANY_A).single();
  return data!.id as string;
}

test.describe("complete finance workflow", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("draft → approval (reject, resubmit, approve) → issue → PDF → payment → receipt → expenses → balances → portal → audit", async ({
    page,
    browser,
    baseURL,
    isMobile,
  }) => {
    test.skip(isMobile, "data-changing flow; run once");
    test.setTimeout(120_000);
    const stamp = `${Date.now()}`;
    const commodity = `E2E Finance workflow ${stamp}`;
    const company = await companyId();

    // A fresh import shipment (booked by the import officer) so profitability figures are exact.
    const imp = await signedIn(USERS.imp);
    const alpha = await imp.from("clients").select("id").eq("name", CLIENT_ALPHA).single();
    const shipment = await imp
      .from("shipments")
      .insert({ company_id: company, client_id: alpha.data!.id, direction: "import", load_type: "fcl", commodity })
      .select("id, reference")
      .single();
    expect(shipment.error).toBeNull();
    const shipmentRef = shipment.data!.reference as string;

    // 1. Draft invoice in the UI: service 1,000 (standard rated) + disbursement 200.
    await gotoSettled(page, "/invoices/new");
    await page.getByLabel(/^Client\*?$/).selectOption({ label: ALPHA_LABEL });
    const shipmentValue = await page.locator("#shipmentId option", { hasText: commodity }).getAttribute("value");
    await page.locator("#shipmentId").selectOption(shipmentValue!);
    await page.getByLabel("Description, line 1").fill("E2E FW customs clearance");
    await page.getByLabel("Unit price, line 1").fill("1000");
    await page.getByLabel("Tax treatment, line 1").selectOption({ label: "Standard rated (STD)" });
    await page.getByRole("button", { name: "Add line" }).click();
    await page.getByLabel("Type, line 2").selectOption({ label: "Disbursement (recoverable)" });
    await page.getByLabel("Description, line 2").fill("E2E FW import duty paid");
    await page.getByLabel("Unit price, line 2").fill("200");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\?created=1$/);
    await settle(page);
    const invoiceId = /\/invoices\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    await expect(page.getByTestId("grand-total")).toContainText("1,400.00");
    await expect(page.getByTestId("tax-total")).toContainText("200.00");

    // 2. Submit for approval.
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(page.getByTestId("invoice-status")).toHaveText("Pending approval");

    // 3. Approver rejects with a reason; the accountant resubmits; the approver approves.
    const admin = await pageAs(browser, baseURL, "admin");
    await gotoSettled(admin, "/invoices/approvals");
    await admin.getByRole("table", { name: "Invoices awaiting approval" }).locator(`a[href="/invoices/${invoiceId}"]`).click();
    await expect(admin).toHaveURL(`/invoices/${invoiceId}`);
    await settle(admin);
    await admin.getByRole("button", { name: "Reject…" }).click();
    await admin.getByLabel(/^Reason for rejection\*?$/).fill("E2E FW please confirm the duty amount");
    await admin.getByRole("button", { name: "Send back to draft" }).click();
    await expect(admin.getByTestId("invoice-status")).toHaveText("Draft");

    await page.reload();
    await settle(page);
    await expect(page.getByText("Returned by the approver:")).toBeVisible();
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(page.getByTestId("invoice-status")).toHaveText("Pending approval");

    await gotoSettled(admin, `/invoices/${invoiceId}`);
    await admin.getByRole("button", { name: "Approve invoice" }).click();
    await expect(admin.getByTestId("invoice-status")).toHaveText("Approved");

    // 4. Issue.
    await admin.getByRole("button", { name: "Issue invoice…" }).click();
    await admin.getByRole("button", { name: "Confirm and issue" }).click();
    await expect(admin.getByTestId("invoice-status")).toHaveText("Issued");
    const invoiceNumber = (await admin.getByRole("heading", { level: 1 }).textContent())!.trim();
    expect(invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);

    // 5. Invoice PDF.
    const [pdfDownload] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("link", { name: "Download PDF" }).click()]);
    const invoicePdf = (await readFile((await pdfDownload.path())!)).toString("latin1");
    expect(invoicePdf.startsWith("%PDF-1.4")).toBe(true);
    for (const t of ["(TAX INVOICE)", `(${invoiceNumber})`, `(${shipmentRef})`, "(GHS 1,400.00)"]) expect(invoicePdf).toContain(t);

    // 6. Partial payment of 500 from the invoice.
    await gotoSettled(page, `/invoices/${invoiceId}`);
    await page.getByRole("link", { name: "Record payment" }).click();
    await page.waitForURL(/\/payments\/new/);
    await settle(page);
    await page.getByRole("textbox", { name: `Amount to apply to ${invoiceNumber}` }).fill("500");
    await page.getByLabel(/^Amount received\*?$/).fill("500");
    await page.getByLabel("Transaction reference").fill(`E2E-FW-${stamp}`);
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByTestId("payment-event")).toContainText("Payment recorded.");
    await settle(page);
    const receipt = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
    const row = page.getByTestId("allocation-row").filter({ hasText: invoiceNumber });
    await expect(row).toContainText("Partially paid");
    await expect(row.getByTestId("allocation-balance")).toContainText("900.00");

    // 7. Receipt.
    const [receiptDownload] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download receipt" }).click()]);
    const receiptPdf = (await readFile((await receiptDownload.path())!)).toString("latin1");
    for (const t of ["(PAYMENT RECEIPT)", `(${receipt})`, `(${invoiceNumber})`, "(GHS 500.00)"]) expect(receiptPdf).toContain(t);

    // 8. Expenses (no expense screen yet: recorded through the existing table and posting triggers, as the accountant).
    const accountant = await signedIn(USERS.accountant);
    const cats = await accountant.from("expense_categories").select("id, name").eq("company_id", company);
    const cat = (name: string) => cats.data!.find((c) => c.name === name)!.id as string;
    const cash = await accountant.from("ledger_accounts").select("id").eq("company_id", company).eq("system_key", "cash").single();
    const shipmentCost = await accountant.from("expenses").insert({
      company_id: company,
      category_id: cat("Port and terminal charges"),
      shipment_id: shipment.data!.id,
      description: "E2E FW terminal handling",
      amount: 300,
      incurred_on: today(),
      paid_from_account_id: cash.data!.id,
    });
    expect(shipmentCost.error).toBeNull();
    const operating = await accountant.from("expenses").insert({
      company_id: company,
      category_id: cat("Office supplies"),
      description: "E2E FW printer paper",
      amount: 75,
      incurred_on: today(),
      paid_from_account_id: cash.data!.id,
    });
    expect(operating.error).toBeNull();
    const ops = await signedIn(USERS.ops);
    const opsExpense = await ops.from("expenses").insert({
      company_id: company,
      category_id: cat("Office supplies"),
      description: "E2E FW not allowed",
      amount: 1,
      incurred_on: today(),
      paid_from_account_id: cash.data!.id,
    });
    expect(opsExpense.error).not.toBeNull();

    // 9. Balances: invoice, payment history and the financial dashboard.
    await gotoSettled(page, `/invoices/${invoiceId}`);
    await expect(page.getByTestId("invoice-status")).toHaveText("Partially paid");
    await expect(page.getByTestId("balance-due")).toContainText("900.00");
    await expect(page.getByTestId("invoice-payment")).toContainText(receipt);

    await gotoSettled(page, `/dashboard/finance?period=custom&from=${today()}&to=${today()}`);
    const profit = page.getByTestId("profitability-row").filter({ hasText: shipmentRef });
    await expect(profit).toContainText("1,000.00"); // service revenue only (tax and disbursement excluded)
    await expect(profit).toContainText("300.00"); // shipment cost
    await expect(profit).toContainText("700.00"); // margin
    await expect(page.locator('[data-kpi="live"]')).toHaveCount(8);
    await expect(page.getByTestId("recent-transaction").filter({ hasText: receipt })).toBeVisible();
    const fig = await accountant.rpc("finance_dashboard", { p_company_id: company, p_from: today(), p_to: today() });
    expect(fig.error).toBeNull();
    const d = fig.data as { receivables: { total_base: number }; expenses: { shipment_base: number; operating_base: number }; received: { total_base: number } };
    expect(d.receivables.total_base).toBeGreaterThanOrEqual(900);
    expect(d.received.total_base).toBeGreaterThanOrEqual(500);
    expect(d.expenses.shipment_base).toBeGreaterThanOrEqual(300);
    expect(d.expenses.operating_base).toBeGreaterThanOrEqual(75);

    // 10. The client sees the issued invoice with its balance, but not a draft.
    const draftId = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E FW unsent draft", quantity: 1, unit_price: 10 });
    const client = await pageAs(browser, baseURL, "client");
    await client.goto(`/portal/invoices?q=${invoiceNumber}`);
    const card = client.getByTestId("portal-invoice").filter({ hasText: invoiceNumber });
    await expect(card.getByTestId("portal-invoice-balance")).toContainText("900.00");
    await expect(card).toContainText(shipmentRef);
    expect((await client.goto(`/portal/invoices/${draftId}`))?.status()).toBe(404);

    // Financial audit history: visible to finance roles, hidden from operations staff.
    const adminDb = await signedIn(USERS.admin);
    const audit = await adminDb.from("audit_logs").select("action").eq("entity_type", "invoices").eq("entity_id", invoiceId);
    expect((audit.data ?? []).length).toBeGreaterThanOrEqual(6); // created, lines, submitted, rejected, resubmitted, approved, issued, paid
    const opsAudit = await ops.from("audit_logs").select("action").eq("entity_type", "invoices").eq("entity_id", invoiceId);
    expect(opsAudit.data ?? []).toEqual([]);
    await gotoSettled(admin, `/invoices/${invoiceId}`);
    await expect(admin.getByTestId("history-event").filter({ hasText: "Sent back to draft" })).toContainText("E2E FW please confirm the duty amount");

    await admin.context().close();
    await client.context().close();
  });
});

test.describe("financial dashboard security", () => {
  for (const user of ["ops", "imp"] as const) {
    test.describe(`${user} (operational role)`, () => {
      test.use({ storageState: storageStatePath(user) });

      test("cannot open the financial dashboard or read its figures", async ({ page }) => {
        await gotoSettled(page, "/dashboard/finance");
        await expect(page.getByText(ACCESS_DENIED).filter({ visible: true }).first()).toBeVisible();
        await gotoSettled(page, "/dashboard");
        await expect(page.locator("#finance-kpis")).toHaveCount(0);
        await expect(page.getByText("Open financial dashboard")).toHaveCount(0);
        const db = await signedIn(USERS[user]);
        const res = await db.rpc("finance_dashboard", { p_company_id: await companyId(), p_from: "2026-01-01", p_to: "2026-12-31" });
        expect(res.error?.code).toBe("42501");
      });
    });
  }

  test.describe("client portal user", () => {
    test.use({ storageState: storageStatePath("client") });

    test("is redirected away and refused by the database", async ({ page }) => {
      await page.goto("/dashboard/finance");
      await expect(page).toHaveURL(/\/portal/);
      const db = await signedIn(USERS.client);
      const res = await db.rpc("finance_dashboard", { p_company_id: await companyId(), p_from: "2026-01-01", p_to: "2026-12-31" });
      expect(res.error?.code).toBe("42501");
    });
  });

  test("another company's administrator cannot read this company's figures", async () => {
    const other = await signedIn(USERS.otherAdmin);
    const res = await other.rpc("finance_dashboard", { p_company_id: await companyId(), p_from: "2026-01-01", p_to: "2026-12-31" });
    expect(res.error?.code).toBe("42501");
  });

  test.describe("accountant", () => {
    test.use({ storageState: storageStatePath("accountant") });

    test("sees live figures on the dashboard and the financial dashboard with period filters", async ({ page }) => {
      await gotoSettled(page, "/dashboard");
      await expect(page.locator("#finance-kpis")).toBeVisible();
      await expect(page.locator('[data-kpi="live"]').filter({ hasText: "Outstanding receivables" })).toBeVisible();
      await page.getByRole("link", { name: "Open financial dashboard" }).click();
      await page.waitForURL(/\/dashboard\/finance/);
      await settle(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Financial dashboard");
      await page.locator('select[name="period"]').selectOption({ label: "This year" });
      await page.getByRole("button", { name: "Apply" }).click();
      await expect(page).toHaveURL(/period=this_year/);
      await settle(page);
      await expect(page.getByTestId("finance-period")).toContainText("This year");
      for (const id of ["finance-profitability", "finance-ageing", "finance-breakdowns", "finance-recent"]) await expect(page.getByTestId(id)).toBeVisible();
    });
  });
});
