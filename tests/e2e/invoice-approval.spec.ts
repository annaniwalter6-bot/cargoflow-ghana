import { readFile } from "node:fs/promises";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { apiDraft, rpcOrThrow, signedIn } from "./finance-helpers";
import { CLIENT_ALPHA, CLIENT_BETA, USERS, gotoSettled, settle, storageStatePath } from "./support";

/**
 * Phase 4, Task 2 — approval and issuance screens over the existing workflow
 * RPCs. Drafts are made by the accountant; the super administrator approves
 * and issues (the drafter may never approve or issue their own invoice).
 */

const ACCESS_DENIED = "You do not have permission to view this page";
const INVOICE_NUMBER = /^INV-\d{4}-\d{6}$/;

async function asAdmin(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath("admin"), baseURL });
  return context.newPage();
}

const status = (page: Page) => page.getByTestId("invoice-status");
const event = (page: Page) => page.getByTestId("invoice-event");

test.describe("approval and issuance", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("submit, reject with a reason, resubmit, approve, issue — with history and PDF", async ({ page, browser, baseURL, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    const accountant = await signedIn(USERS.accountant);
    const id = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Approval flow fee", quantity: 2, unit_price: 500, taxCode: "STD" });

    // Accountant submits the draft.
    await gotoSettled(page, `/invoices/${id}`);
    await expect(status(page)).toHaveText("Draft");
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(event(page)).toContainText("Submitted for approval");
    await expect(status(page)).toHaveText("Pending approval");
    await expect(page.getByRole("link", { name: "Edit draft" })).toHaveCount(0);
    // The accountant cannot approve.
    await expect(page.getByRole("button", { name: "Approve invoice" })).toHaveCount(0);
    await expect(page.getByTestId("approval-actions")).toContainText("Waiting for an approver");

    // Approver sees it in the queue and rejects it — a reason is mandatory.
    const admin = await asAdmin(browser, baseURL);
    await gotoSettled(admin, "/invoices/approvals");
    const pending = admin.getByRole("table", { name: "Invoices awaiting approval" });
    await pending.locator(`a[href="/invoices/${id}"]`).click();
    await expect(admin).toHaveURL(`/invoices/${id}`);
    await settle(admin);
    await expect(admin.getByTestId("invoice-client")).toContainText(CLIENT_ALPHA);
    await expect(admin.getByTestId("grand-total")).toContainText("1,200.00");
    await expect(admin.getByTestId("tax-vat")).toContainText("150.00");

    await admin.getByRole("button", { name: "Reject…" }).click();
    await admin.getByRole("button", { name: "Send back to draft" }).click();
    await expect(admin.locator("#reject-reason-error")).toHaveText("Give a reason (at least 3 characters)");
    await expect(status(admin)).toHaveText("Pending approval");
    await admin.getByLabel(/^Reason for rejection\*?$/).fill("E2E wrong NHIL treatment");
    await admin.getByRole("button", { name: "Send back to draft" }).click();
    await expect(event(admin)).toContainText("sent back to draft");
    await expect(status(admin)).toHaveText("Draft");

    // The drafter sees the reason and resubmits.
    await page.reload();
    await settle(page);
    await expect(page.getByText("Returned by the approver:")).toBeVisible();
    await expect(page.getByText("E2E wrong NHIL treatment").first()).toBeVisible();
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(status(page)).toHaveText("Pending approval");

    // Approve, then issue. The number comes from the database.
    await gotoSettled(admin, `/invoices/${id}`);
    await admin.getByRole("button", { name: "Approve invoice" }).click();
    await expect(event(admin)).toContainText("Invoice approved");
    await expect(status(admin)).toHaveText("Approved");
    await gotoSettled(admin, "/invoices/approvals");
    await expect(admin.getByRole("table", { name: "Approved invoices ready to issue" }).locator(`a[href="/invoices/${id}"]`)).toBeVisible();
    await gotoSettled(admin, `/invoices/${id}`);
    await admin.getByRole("button", { name: "Issue invoice…" }).click();
    await admin.getByRole("button", { name: "Confirm and issue" }).click();
    await expect(event(admin)).toContainText(/Invoice issued as INV-\d{4}-\d{6}/);
    await expect(status(admin)).toHaveText("Issued");
    await expect(admin.getByRole("heading", { level: 1 })).toHaveText(INVOICE_NUMBER);
    const number = (await admin.getByRole("heading", { level: 1 }).textContent())!.trim();
    await expect(admin.getByTestId("invoice-locked")).toBeVisible();
    await expect(admin.getByTestId("approval-actions")).toHaveCount(0);

    // Approval history with timestamps, from the audit log.
    const history = admin.getByTestId("history-event");
    await expect(history).toHaveCount(6);
    expect(await history.evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")))).toEqual([
      "drafted",
      "submitted",
      "sent_back",
      "submitted",
      "approved",
      "issued",
    ]);
    await expect(history.nth(2)).toContainText("E2E wrong NHIL treatment");
    await expect(history.nth(5)).toContainText(number);
    await expect(history.nth(4)).toContainText(USERS.admin.fullName);
    await expect(history.nth(1)).toContainText(USERS.accountant.fullName);
    await expect(history.first().locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
    await expect(admin.getByTestId("workflow-steps")).toContainText(USERS.admin.fullName);

    // Downloadable PDF of the issued invoice.
    const [download] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("link", { name: "Download PDF" }).click()]);
    expect(download.suggestedFilename()).toBe(`${number}.pdf`);
    const pdf = (await readFile((await download.path())!)).toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("(TAX INVOICE)");
    expect(pdf).toContain(`(${number})`);
    expect(pdf).toContain(`(${CLIENT_ALPHA})`);
    expect(pdf).toContain("(GHS 1,200.00)");

    // The issued invoice cannot be changed: no edit screen, and the database refuses.
    await gotoSettled(admin, `/invoices/${id}/edit`);
    await expect(admin.getByTestId("invoice-locked")).toContainText("Only draft invoices can be edited");
    const tamper = await accountant.from("invoices").update({ notes: "tamper" }).eq("id", id).select("id");
    expect(tamper.error?.message ?? "").toMatch(/Only draft invoices can be edited/);
    await admin.context().close();
  });

  test("issues a USD invoice at a given exchange rate", async ({ browser, baseURL, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    const accountant = await signedIn(USERS.accountant);
    const adminDb = await signedIn(USERS.admin);
    const id = await apiDraft(accountant, CLIENT_BETA, { description: "E2E USD freight handling", quantity: 1, unit_price: 250 }, "USD");
    await rpcOrThrow(accountant, "submit_invoice", { p_invoice_id: id });
    await rpcOrThrow(adminDb, "approve_invoice", { p_invoice_id: id });

    const admin = await asAdmin(browser, baseURL);
    await gotoSettled(admin, `/invoices/${id}`);
    await admin.getByLabel("Exchange rate (GHS per USD)").fill("abc");
    await admin.getByRole("button", { name: "Issue invoice…" }).click();
    await admin.getByRole("button", { name: "Confirm and issue" }).click();
    await expect(admin.locator("#exchange-rate-error")).toHaveText("Enter a rate above 0 (up to 6 decimals)");
    await expect(status(admin)).toHaveText("Approved");

    await admin.getByLabel("Exchange rate (GHS per USD)").fill("15.5");
    await admin.getByRole("button", { name: "Confirm and issue" }).click();
    await expect(status(admin)).toHaveText("Issued");
    const { data } = await adminDb.from("invoices").select("exchange_rate, invoice_number, currency").eq("id", id).single();
    expect(Number(data!.exchange_rate)).toBe(15.5);
    expect(data!.invoice_number).toMatch(INVOICE_NUMBER);
    await admin.context().close();
  });

  test("a draft PDF is watermarked and has no invoice number", async ({ page, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const accountant = await signedIn(USERS.accountant);
    const id = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Draft PDF line", quantity: 1, unit_price: 80 });
    const res = await page.request.get(`/api/invoices/${id}/pdf`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="DRAFT-[0-9A-F]{8}\.pdf"/);
    const pdf = (await res.body()).toString("latin1");
    expect(pdf).toContain("(DRAFT INVOICE)");
    expect(pdf).toContain("(DRAFT)");
    expect(pdf).not.toMatch(/INV-\d{4}-\d{6}/);
  });
});

test.describe("separation of duties and permissions", () => {
  test("the drafter can neither approve nor issue their own invoice", async ({ browser, baseURL, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    // The administrator drafts (super_admin also holds invoices.draft) and so may not approve it.
    const adminDb = await signedIn(USERS.admin);
    const id = await apiDraft(adminDb, CLIENT_ALPHA, { description: "E2E Self-drafted fee", quantity: 1, unit_price: 90 });
    await rpcOrThrow(adminDb, "submit_invoice", { p_invoice_id: id });

    const admin = await asAdmin(browser, baseURL);
    await gotoSettled(admin, `/invoices/${id}`);
    await expect(admin.getByTestId("separation-of-duties")).toContainText("another approver must approve it");
    await expect(admin.getByRole("button", { name: "Approve invoice" })).toHaveCount(0);
    await gotoSettled(admin, "/invoices/approvals");
    await expect(admin.getByRole("table", { name: "Invoices awaiting approval" }).getByRole("row", { name: /You drafted this/ }).first()).toBeVisible();
    await admin.context().close();

    // The database refuses as well.
    const own = await adminDb.rpc("approve_invoice", { p_invoice_id: id });
    expect(own.error?.message).toBe("You cannot approve an invoice you drafted");
  });

  test.describe("accountant", () => {
    test.use({ storageState: storageStatePath("accountant") });

    test("cannot approve or issue through the API", async ({ isMobile }) => {
      test.skip(isMobile, "creates data; run once");
      const accountant = await signedIn(USERS.accountant);
      const id = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Accountant cannot approve", quantity: 1, unit_price: 70 });
      await rpcOrThrow(accountant, "submit_invoice", { p_invoice_id: id });
      const approve = await accountant.rpc("approve_invoice", { p_invoice_id: id });
      expect(approve.error).not.toBeNull();
      const issue = await accountant.rpc("issue_invoice", { p_invoice_id: id });
      expect(issue.error).not.toBeNull();
      const { data } = await accountant.from("invoices").select("status, invoice_number").eq("id", id).single();
      expect(data).toEqual({ status: "pending_approval", invoice_number: null });
    });

    test("sees the approval queue read-only", async ({ page }) => {
      await gotoSettled(page, "/invoices/approvals");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approvals");
      await expect(page.getByText("Only the Managing Director or an Administrator can approve and issue.")).toBeVisible();
    });
  });

  test.describe("operations staff", () => {
    test.use({ storageState: storageStatePath("ops") });

    test("cannot open the approval queue or download invoice PDFs", async ({ page }) => {
      await gotoSettled(page, "/invoices/approvals");
      // While the route streams, a hidden copy can briefly coexist with the visible one.
      await expect(page.getByText(ACCESS_DENIED).filter({ visible: true }).first()).toBeVisible();
      const res = await page.request.get("/api/invoices/00000000-0000-4000-8000-000000000000/pdf");
      expect(res.status()).toBe(404);
    });
  });

  test.describe("client portal user", () => {
    test.use({ storageState: storageStatePath("client") });

    test("cannot reach approvals or invoice PDFs", async ({ page }) => {
      await gotoSettled(page, "/invoices/approvals");
      await expect(page).toHaveURL(/\/portal/);
      await settle(page);
      const res = await page.request.get("/api/invoices/00000000-0000-4000-8000-000000000000/pdf", { maxRedirects: 0 });
      expect([302, 303, 307, 404]).toContain(res.status());
      expect(res.headers()["content-type"] ?? "").not.toContain("application/pdf");
    });
  });
});
