import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { apiIssuedInvoice, signedIn } from "./finance-helpers";
import { CLIENT_BETA, COMPANY_A, USERS, gotoSettled, settle, storageStatePath } from "./support";

/**
 * Phase 4, Task 3 — client payments and receipts. Recording goes through the
 * transactional record_client_payment function; allocation rules, invoice
 * balances, receipt numbers and exchange rates come from the database.
 */

const ACCESS_DENIED = "You do not have permission to view this page";
const RECEIPT = /^RCT-\d{4}-\d{6}$/;
const BETA_LABEL = `${CLIENT_BETA} (E2E-BETA)`;
const unique = () => `E2E-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

async function fillPayment(page: Page, p: { amount: string; method?: string; reference?: string; currency?: string; rate?: string }) {
  if (p.currency) await page.getByLabel(/^Currency\*?$/).selectOption(p.currency);
  if (p.rate) await page.getByLabel(/^Exchange rate/).fill(p.rate);
  await page.getByLabel(/^Amount received\*?$/).fill(p.amount);
  if (p.method) await page.getByLabel(/^Payment method\*?$/).selectOption({ label: p.method });
  if (p.reference) await page.getByLabel("Transaction reference").fill(p.reference);
}

test.describe("recording payments", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("one payment settles one invoice in full and another in part; balances, history and receipt", async ({ page, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    const accountant = await signedIn(USERS.accountant);
    const admin = await signedIn(USERS.admin);
    const a = await apiIssuedInvoice(accountant, admin, CLIENT_BETA, 100);
    const b = await apiIssuedInvoice(accountant, admin, CLIENT_BETA, 300);
    const reference = unique();

    // Started from invoice A ("Record payment"): client and invoice are preselected.
    await gotoSettled(page, `/invoices/${a.id}`);
    await page.getByRole("link", { name: "Record payment" }).click();
    await page.waitForURL(/\/(payments|invoices)\//);
    await settle(page);
    await expect(page.getByLabel(/^Client\*?$/)).toHaveValue(/.+/);
    await expect(page.getByRole("checkbox", { name: `Apply to ${a.number}` })).toBeChecked();
    await expect(page.getByRole("textbox", { name: `Amount to apply to ${a.number}` })).toHaveValue("100.00");

    await fillPayment(page, { amount: "250", method: "Mobile money", reference });
    await page.getByRole("checkbox", { name: `Apply to ${b.number}` }).check();
    // Suggested: what is left of the payment (150), not the full balance (300).
    await expect(page.getByRole("textbox", { name: `Amount to apply to ${b.number}` })).toHaveValue("150.00");
    await expect(page.getByTestId("summary-applied")).toContainText("250.00");
    await expect(page.getByTestId("summary-credit")).toContainText("0.00");
    await page.getByLabel("Description").fill("E2E settlement");
    await page.getByRole("button", { name: "Record payment" }).click();

    await expect(page).toHaveURL(/\/payments\/[0-9a-f-]{36}\?recorded=1$/);
    await settle(page);
    await expect(page.getByTestId("payment-event")).toContainText("Payment recorded.");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(RECEIPT);
    const receipt = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
    await expect(page.getByTestId("payment-status")).toHaveText("Recorded");
    await expect(page.getByTestId("allocation-row")).toHaveCount(2);
    const rowA = page.getByTestId("allocation-row").filter({ hasText: a.number });
    const rowB = page.getByTestId("allocation-row").filter({ hasText: b.number });
    await expect(rowA).toContainText("Paid");
    await expect(rowA.getByTestId("allocation-balance")).toContainText("0.00");
    await expect(rowB).toContainText("Partially paid");
    await expect(rowB.getByTestId("allocation-balance")).toContainText("150.00");
    await expect(page.getByTestId("payment-unallocated")).toContainText("0.00");

    // Payment history and updated balance on the invoice.
    await gotoSettled(page, `/invoices/${b.id}`);
    await expect(page.getByTestId("invoice-status")).toHaveText("Partially paid");
    await expect(page.getByTestId("invoice-payments-balance")).toContainText("150.00");
    await expect(page.getByTestId("invoice-payment")).toHaveCount(1);
    await expect(page.getByTestId("invoice-payment")).toContainText(receipt);
    await expect(page.getByTestId("invoice-payment")).toContainText("Mobile money");

    // Receipt PDF.
    await page.getByTestId("invoice-payment").getByRole("link", { name: receipt }).click();
    await page.waitForURL(/\/(payments|invoices)\//);
    await settle(page);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download receipt" }).click()]);
    expect(download.suggestedFilename()).toBe(`${receipt}.pdf`);
    const pdf = (await readFile((await download.path())!)).toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    for (const t of ["(PAYMENT RECEIPT)", `(${receipt})`, `(${a.number})`, `(${b.number})`, "(GHS 250.00)", `(${reference})`]) expect(pdf).toContain(t);

    // Listed and searchable.
    await gotoSettled(page, `/payments?q=${encodeURIComponent(reference)}`);
    await expect(page.getByRole("link", { name: receipt })).toBeVisible();
    await gotoSettled(page, `/payments?method=cash&q=${encodeURIComponent(reference)}`);
    await expect(page.getByText("No payments match these filters")).toBeVisible();
  });

  test("unapplied money is kept as credit, applied later, and the payment can be reversed without deleting it", async ({ page, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    const accountant = await signedIn(USERS.accountant);
    const admin = await signedIn(USERS.admin);
    const c = await apiIssuedInvoice(accountant, admin, CLIENT_BETA, 200);

    await gotoSettled(page, "/payments/new");
    await page.getByLabel(/^Client\*?$/).selectOption({ label: BETA_LABEL });
    await fillPayment(page, { amount: "80", method: "Cash", reference: unique() });
    await expect(page.getByTestId("summary-credit")).toContainText("80.00");
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByTestId("payment-event")).toContainText("Payment recorded.");
    await expect(page.getByTestId("payment-unallocated")).toContainText("80.00");
    const paymentUrl = page.url().replace(/\?.*$/, "");

    // Apply 50 of the credit to invoice C.
    await page.getByLabel(`Credit to apply to ${c.number}`).fill("50");
    await page.getByRole("button", { name: "Apply credit" }).click();
    await expect(page.getByTestId("payment-event")).toContainText("Credit applied");
    await expect(page.getByTestId("payment-unallocated")).toContainText("30.00");
    await expect(page.getByTestId("allocation-row").filter({ hasText: c.number }).getByTestId("allocation-balance")).toContainText("150.00");

    // Reverse: reason required; the payment and its allocation stay on record.
    await page.getByRole("button", { name: "Reverse payment…" }).click();
    await page.getByRole("button", { name: "Reverse payment", exact: true }).click();
    await expect(page.locator("#reverse-reason-error")).toHaveText("Give a reason (at least 3 characters)");
    await page.getByLabel(/^Reason for reversal\*?$/).fill("E2E cash miscounted");
    await page.getByRole("button", { name: "Reverse payment", exact: true }).click();
    await expect(page.getByTestId("payment-event")).toContainText("Payment reversed");
    await expect(page.getByTestId("payment-status")).toHaveText("Reversed");
    await expect(page.getByTestId("payment-reversed")).toContainText("E2E cash miscounted");
    await expect(page.getByTestId("allocation-row")).toContainText("reversed");
    await expect(page.getByRole("button", { name: "Reverse payment…" })).toHaveCount(0);

    await gotoSettled(page, `/invoices/${c.id}`);
    await expect(page.getByTestId("invoice-status")).toHaveText("Issued");
    await expect(page.getByTestId("invoice-payments-balance")).toContainText("200.00");
    await expect(page.getByTestId("invoice-payment")).toContainText("Reversed");

    const res = await page.request.get(`${paymentUrl.replace("/payments/", "/api/payments/")}/receipt`);
    expect(res.status()).toBe(200);
    expect((await res.body()).toString("latin1")).toContain("(REVERSED)");
  });

  test("a USD payment uses its own exchange rate against a USD invoice", async ({ page, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    const accountant = await signedIn(USERS.accountant);
    const admin = await signedIn(USERS.admin);
    const u = await apiIssuedInvoice(accountant, admin, CLIENT_BETA, 100, "USD", 15);

    await gotoSettled(page, `/payments/new?invoice=${u.id}`);
    await expect(page.getByLabel(/^Currency\*?$/)).toHaveValue("USD");
    await expect(page.getByLabel(/^Deposited to\*?$/).locator("option:checked")).toContainText("Bank — USD");
    await fillPayment(page, { amount: "100", rate: "15.5", reference: unique() });
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByTestId("payment-event")).toContainText("Payment recorded.");
    await expect(page.getByTestId("payment-currency")).toContainText("Rate 15.5 GHS per USD");
    const row = page.getByTestId("allocation-row");
    await expect(row).toContainText("Paid");
    await expect(row).toContainText("Exchange difference posted");
  });

  test("duplicate payments are caught: same submission never records twice; a look-alike needs confirmation", async ({ page, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    const accountant = await signedIn(USERS.accountant);
    const company = await accountant.from("companies").select("id").eq("name", COMPANY_A).single();
    const client = await accountant.from("clients").select("id").eq("name", CLIENT_BETA).single();
    const account = await accountant.from("ledger_accounts").select("id").eq("company_id", company.data!.id).eq("system_key", "cash").single();
    const reference = unique();
    const submission = crypto.randomUUID();
    const args = {
      p_company_id: company.data!.id,
      p_client_id: client.data!.id,
      p_received_on: new Date().toISOString().slice(0, 10),
      p_amount: 42,
      p_currency: "GHS",
      p_method: "cash",
      p_deposit_account_id: account.data!.id,
      p_submission_id: submission,
      p_reference: reference,
    };
    const first = await accountant.rpc("record_client_payment", args);
    const second = await accountant.rpc("record_client_payment", args);
    expect(first.error).toBeNull();
    expect(second.data).toBe(first.data);
    const { count } = await accountant.from("client_payments").select("id", { count: "exact", head: true }).eq("submission_id", submission);
    expect(count).toBe(1);

    // A separate form entry with the same client, amount and reference is flagged before saving.
    await gotoSettled(page, "/payments/new");
    await page.getByLabel(/^Client\*?$/).selectOption({ label: BETA_LABEL });
    await fillPayment(page, { amount: "42", method: "Cash", reference });
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByText("This looks like a payment already recorded")).toBeVisible();
    await expect(page).toHaveURL(/\/payments\/new$/);
    await settle(page);
    await page.getByLabel("This is a separate payment, not a duplicate. Record it anyway.").check();
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByTestId("payment-event")).toContainText("Payment recorded.");
  });

  test("the form refuses to apply more than the payment", async ({ page, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const accountant = await signedIn(USERS.accountant);
    const admin = await signedIn(USERS.admin);
    const d = await apiIssuedInvoice(accountant, admin, CLIENT_BETA, 90);
    await gotoSettled(page, `/payments/new?invoice=${d.id}`);
    await fillPayment(page, { amount: "50" });
    await page.getByRole("textbox", { name: `Amount to apply to ${d.number}` }).fill("90");
    await expect(page.getByTestId("summary-credit")).toContainText("40.00");
    await expect(page.getByText("Over-applied")).toBeVisible();
    await expect(page.getByRole("button", { name: "Record payment" })).toBeDisabled();
  });

  test("lists payments with filters", async ({ page }) => {
    await gotoSettled(page, "/payments");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Client payments");
    await expect(page.getByRole("link", { name: "Record payment" }).first()).toBeVisible();
    // While the route streams, a hidden copy of the page can briefly coexist with the visible one.
    await page.getByLabel("Filter by status").filter({ visible: true }).first().selectOption({ label: "Reversed" });
    await expect(page).toHaveURL(/status=reversed/);
    await settle(page);
  });
});

test.describe("permissions", () => {
  test.describe("operations staff", () => {
    test.use({ storageState: storageStatePath("ops") });

    test("cannot see or record payments, or download receipts", async ({ page }) => {
      for (const path of ["/payments", "/payments/new", "/payments/00000000-0000-4000-8000-000000000000"]) {
        await gotoSettled(page, path);
        await expect(page.getByText(ACCESS_DENIED).filter({ visible: true }).first(), path).toBeVisible();
      }
      const res = await page.request.get("/api/payments/00000000-0000-4000-8000-000000000000/receipt");
      expect(res.status()).toBe(404);
      const ops = await signedIn(USERS.ops);
      const { data, error } = await ops.from("client_payments").select("id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
      const rec = await ops.rpc("record_client_payment", {
        p_company_id: "00000000-0000-4000-8000-000000000000",
        p_client_id: "00000000-0000-4000-8000-000000000000",
        p_received_on: "2026-12-09",
        p_amount: 1,
        p_currency: "GHS",
        p_method: "cash",
        p_deposit_account_id: "00000000-0000-4000-8000-000000000000",
        p_submission_id: crypto.randomUUID(),
      });
      expect(rec.error).not.toBeNull();
    });
  });

  test.describe("client portal user", () => {
    test.use({ storageState: storageStatePath("client") });

    test("is kept out of payments and receipts", async ({ page }) => {
      await gotoSettled(page, "/payments");
      await expect(page).toHaveURL(/\/portal/);
      await settle(page);
      const res = await page.request.get("/api/payments/00000000-0000-4000-8000-000000000000/receipt", { maxRedirects: 0 });
      expect(res.headers()["content-type"] ?? "").not.toContain("application/pdf");
    });
  });
});
