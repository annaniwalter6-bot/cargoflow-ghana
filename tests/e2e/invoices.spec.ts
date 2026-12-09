import { expect, test, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  CLIENT_ALPHA,
  CLIENT_BETA,
  COMPANY_A,
  E2E_PASSWORD,
  SEEDED_IMPORT_COMMODITY,
  USERS,
  formAlert,
  loadLocalEnv,
  storageStatePath,
} from "./support";

/**
 * Phase 4, Task 1 — invoice management screens (drafting only; approval,
 * payments and the portal are out of scope). Totals and tax are asserted as
 * the database computes them: VAT 15%, NHIL 2.5%, GETFund 2.5% on the same base.
 */

const ACCESS_DENIED = "You do not have permission to view this page";
const DRAFT_URL = /\/invoices\/([0-9a-f-]{36})\?created=1$/;
const ALPHA_LABEL = `${CLIENT_ALPHA} (E2E-ALPHA)`;
const BETA_LABEL = `${CLIENT_BETA} (E2E-BETA)`;
const STD = "Standard rated (STD)";
const ZERO = "Zero rated (ZERO)";

loadLocalEnv();

/** A Supabase client signed in as an E2E user (anon key + RLS — exactly what the browser could do). */
async function signedIn(user: { email: string }): Promise<SupabaseClient> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await db.auth.signInWithPassword({ email: user.email, password: E2E_PASSWORD });
  if (error) throw new Error(`sign in ${user.email}: ${error.message}`);
  return db;
}

/** Drafts an invoice through the API as the accountant (for list/filter and lock tests). */
async function apiDraft(db: SupabaseClient, clientName: string, line = { description: "E2E Handling", quantity: 1, unit_price: 100 }) {
  const company = await db.from("companies").select("id").eq("name", COMPANY_A).single();
  const client = await db.from("clients").select("id").eq("name", clientName).single();
  if (company.error || client.error) throw new Error("lookup failed");
  const inv = await db.from("invoices").insert({ company_id: company.data.id, client_id: client.data.id, currency: "GHS" }).select("id").single();
  if (inv.error) throw new Error(`draft: ${inv.error.message}`);
  const item = await db
    .from("invoice_items")
    .insert({ company_id: company.data.id, invoice_id: inv.data.id, item_type: "service", ...line });
  if (item.error) throw new Error(`line: ${item.error.message}`);
  return inv.data.id as string;
}

/** Resolves when the next server-action POST from the current page completes. */
function actionResponse(page: Page) {
  return page.waitForResponse((r) => r.request().method() === "POST" && r.request().headers()["next-action"] !== undefined);
}

async function chooseSeededShipment(page: Page, select = "#shipmentId") {
  const value = await page.locator(`${select} option`, { hasText: SEEDED_IMPORT_COMMODITY }).getAttribute("value");
  await page.locator(select).selectOption(value!);
}

async function fillDraftLine(page: Page, n: number, line: { type?: string; description: string; quantity: string; price: string; tax?: string }) {
  if (line.type) await page.getByLabel(`Type, line ${n}`).selectOption({ label: line.type });
  await page.getByLabel(`Description, line ${n}`).fill(line.description);
  await page.getByLabel(`Quantity, line ${n}`).fill(line.quantity);
  await page.getByLabel(`Unit price, line ${n}`).fill(line.price);
  if (line.tax) await page.getByLabel(`Tax treatment, line ${n}`).selectOption({ label: line.tax });
}

test.describe("accountant: drafting invoices", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("creates a draft with several lines linked to a client's shipment; tax and totals come from the database", async ({ page, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    await page.goto("/invoices/new");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("New invoice");

    await page.getByLabel(/^Client\*?$/).selectOption({ label: ALPHA_LABEL });
    // Only the chosen client's shipments are offered.
    await expect(page.locator("#shipmentId option", { hasText: SEEDED_IMPORT_COMMODITY })).toHaveCount(1);
    await chooseSeededShipment(page);
    await page.getByLabel(/^Currency\*?$/).selectOption("GHS");

    await fillDraftLine(page, 1, { description: "E2E Customs clearance", quantity: "2", price: "500", tax: STD });
    await page.getByRole("button", { name: "Add line" }).click();
    await fillDraftLine(page, 2, { type: "Disbursement (recoverable)", description: "E2E Port charges paid", quantity: "1", price: "300" });
    // Disbursements carry no tax: the control is locked.
    await expect(page.getByLabel("Tax treatment, line 2")).toBeDisabled();
    await page.getByRole("button", { name: "Add line" }).click();
    await fillDraftLine(page, 3, { description: "E2E Line to drop", quantity: "1", price: "1" });
    await page.getByRole("button", { name: "Remove line 3" }).click();
    await expect(page.getByTestId("draft-line")).toHaveCount(2);

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(DRAFT_URL);
    await expect(page.getByText("Draft invoice saved.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Draft [0-9A-F]{8}$/);
    await expect(page.getByTestId("invoice-status")).toHaveText("Draft");
    await expect(page.getByTestId("invoice-client")).toContainText(CLIENT_ALPHA);
    await expect(page.getByTestId("invoice-shipment")).toHaveText(/^CFG-IMP-\d{4}-\d{5}$/);

    await expect(page.getByTestId("invoice-line")).toHaveCount(2);
    await expect(page.getByTestId("subtotal-services")).toContainText("1,000.00");
    await expect(page.getByTestId("subtotal-disbursements")).toContainText("300.00");
    await expect(page.getByTestId("tax-vat")).toContainText("150.00");
    await expect(page.getByTestId("tax-nhil")).toContainText("25.00");
    await expect(page.getByTestId("tax-getfund")).toContainText("25.00");
    await expect(page.getByTestId("tax-total")).toContainText("200.00");
    await expect(page.getByTestId("grand-total")).toContainText("1,500.00");
    await expect(page.getByTestId("balance-due")).toContainText("1,500.00");

    // Preview before submission: clearly a draft, nothing numbered yet.
    await page.getByRole("link", { name: "Preview" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("DRAFT INVOICE");
    await expect(page.getByTestId("preview-number")).toHaveText("Number assigned on issue");
    await expect(page.getByTestId("preview-client")).toHaveText(CLIENT_ALPHA);
    await expect(page.getByTestId("preview-shipment")).toHaveText(/^CFG-IMP-/);
    await expect(page.getByTestId("preview-draft-note")).toBeVisible();
    await expect(page.getByTestId("grand-total")).toContainText("1,500.00");
    // No approval workflow in this task.
    await expect(page.getByRole("button", { name: /submit/i })).toHaveCount(0);
  });

  test("reopens and edits a draft: lines, header and totals stay in sync", async ({ page, isMobile }) => {
    test.skip(isMobile, "data-changing flow; run once");
    await page.goto("/invoices/new");
    await page.getByLabel(/^Client\*?$/).selectOption({ label: ALPHA_LABEL });
    await fillDraftLine(page, 1, { description: "E2E Agency fee", quantity: "1", price: "100", tax: STD });
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(DRAFT_URL);
    const id = DRAFT_URL.exec(page.url())![1]!;
    await expect(page.getByTestId("grand-total")).toContainText("120.00");

    await page.getByRole("link", { name: "Edit draft" }).click();
    await expect(page).toHaveURL(`/invoices/${id}/edit`);

    // Edit an existing line.
    await page.getByLabel("Unit price, line 1").fill("200");
    await page.getByRole("button", { name: "Save line 1" }).click();
    await expect(page.getByTestId("grand-total")).toContainText("240.00");
    await expect(page.getByTestId("line-summary").first()).toContainText("40.00");

    // Add a zero-rated service and a disbursement.
    await page.getByLabel("Description, new line").fill("E2E Export documentation");
    await page.getByLabel("Unit price, new line").fill("50");
    await page.getByLabel("Tax treatment, new line").selectOption({ label: ZERO });
    await page.getByRole("button", { name: "Add line" }).click();
    await expect(page.getByTestId("invoice-line-editor")).toHaveCount(2);
    await expect(page.getByTestId("grand-total")).toContainText("290.00");
    // The add form is cleared after a successful add.
    await expect(page.getByLabel("Description, new line")).toHaveValue("");

    await page.getByLabel("Type, new line").selectOption({ label: "Disbursement (recoverable)" });
    await expect(page.getByLabel("Tax treatment, new line")).toBeDisabled();
    await page.getByLabel("Description, new line").fill("E2E Shipping line charges");
    await page.getByLabel("Unit price, new line").fill("10");
    await page.getByRole("button", { name: "Add line" }).click();
    await expect(page.getByTestId("invoice-line-editor")).toHaveCount(3);
    await expect(page.getByTestId("subtotal-disbursements")).toContainText("10.00");
    await expect(page.getByTestId("grand-total")).toContainText("300.00");

    // Remove the zero-rated line.
    await page.getByRole("button", { name: "Remove line 2" }).click();
    await expect(page.getByTestId("invoice-line-editor")).toHaveCount(2);
    await expect(page.getByTestId("grand-total")).toContainText("250.00");

    // Header edits persist, including a second save (React 19 form-reset regression).
    await page.getByLabel("Notes").fill("E2E first note");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Draft saved.")).toBeVisible();
    await page.getByLabel("Due date").fill("2027-03-31");
    await Promise.all([actionResponse(page), page.getByRole("button", { name: "Save details" }).click()]);
    await page.reload();
    await expect(page.getByLabel("Notes")).toHaveValue("E2E first note");
    await expect(page.getByLabel("Due date")).toHaveValue("2027-03-31");

    // A second save of the same line keeps the stored values.
    await page.getByLabel("Description, line 1").fill("E2E Agency fee (revised)");
    await page.getByRole("button", { name: "Save line 1" }).click();
    await expect(page.getByTestId("invoice-line-editor").first().getByText("Line saved.")).toBeVisible();
    await Promise.all([actionResponse(page), page.getByRole("button", { name: "Save line 1" }).click()]);
    await page.reload();
    await expect(page.getByLabel("Description, line 1")).toHaveValue("E2E Agency fee (revised)");
    await expect(page.getByLabel("Unit price, line 1")).toHaveValue("200.00");

    await page.goto(`/invoices/${id}`);
    await expect(page.getByTestId("invoice-line")).toHaveCount(2);
    await expect(page.getByText("E2E Agency fee (revised)")).toBeVisible();
    await expect(page.getByTestId("tax-total")).toContainText("40.00");
    await expect(page.getByTestId("grand-total")).toContainText("250.00");
  });

  test("validates the form and keeps typed lines on error", async ({ page }) => {
    await page.goto("/invoices/new");
    await fillDraftLine(page, 1, { description: "E2E Kept line", quantity: "0", price: "abc" });
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(formAlert(page).filter({ hasText: "Please correct the highlighted fields." })).toBeVisible();
    await expect(page.locator("#clientId-error")).toHaveText("Choose a client");
    await expect(page.locator("#nl-1-qty-error")).toHaveText("Enter a quantity above 0 (up to 3 decimals)");
    await expect(page.locator("#nl-1-price-error")).toHaveText("Enter a price of 0 or more (up to 2 decimals)");
    await expect(page.getByLabel("Description, line 1")).toHaveValue("E2E Kept line");
    await expect(page).toHaveURL(/\/invoices\/new$/);
  });

  test("lists invoices and filters by client, status, date and search", async ({ page, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const db = await signedIn(USERS.accountant);
    const betaId = await apiDraft(db, CLIENT_BETA);
    const row = page.locator(`a[href="/invoices/${betaId}"]`);

    await page.goto("/invoices");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Invoices");
    await expect(page.getByRole("link", { name: "New invoice" })).toBeVisible();

    await page.getByLabel("Filter by client").selectOption({ label: BETA_LABEL });
    await expect(page).toHaveURL(/client=/);
    await expect(row).toBeVisible();
    await page.getByLabel("Filter by client").selectOption({ label: ALPHA_LABEL });
    await expect(row).toHaveCount(0);

    await page.goto("/invoices?status=draft");
    await expect(row).toBeVisible();
    await page.getByLabel("Filter by status").selectOption({ label: "Paid" });
    await expect(page).toHaveURL(/status=paid/);
    await expect(row).toHaveCount(0);

    await page.goto("/invoices");
    await page.getByLabel("Search invoices").fill("Client Beta");
    await expect(page).toHaveURL(/q=Client/);
    await expect(row).toBeVisible();

    const today = new Date().toISOString().slice(0, 10);
    await page.goto(`/invoices?from=${today}&to=${today}`);
    await expect(row).toBeVisible();
    await page.goto(`/invoices?from=2099-01-01`);
    await expect(row).toHaveCount(0);
    await expect(page.getByText("No invoices match these filters")).toBeVisible();
    await page.goto(`/invoices?basis=issue&from=2000-01-01`);
    await expect(row).toHaveCount(0); // drafts have no issue date
  });

  test("issued invoices are read-only", async ({ page, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const accountant = await signedIn(USERS.accountant);
    const admin = await signedIn(USERS.admin);
    const id = await apiDraft(accountant, CLIENT_ALPHA, { description: "E2E Issued fee", quantity: 1, unit_price: 100 });
    // Approval and issue use the existing database workflow (no UI in this task); drafter ≠ approver.
    for (const [db, fn, args] of [
      [accountant, "submit_invoice", { p_invoice_id: id }],
      [admin, "approve_invoice", { p_invoice_id: id }],
      [admin, "issue_invoice", { p_invoice_id: id }],
    ] as const) {
      const { error } = await db.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
    }

    await page.goto(`/invoices/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^INV-\d{4}-\d{6}$/);
    await expect(page.getByTestId("invoice-status")).toHaveText("Issued");
    await expect(page.getByTestId("invoice-locked")).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit draft" })).toHaveCount(0);

    await page.goto(`/invoices/${id}/edit`);
    await expect(page.getByTestId("invoice-locked")).toContainText("Only draft invoices can be edited");
    await expect(page.getByRole("button", { name: "Save details" })).toHaveCount(0);

    await page.goto(`/invoices/${id}/preview`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("TAX INVOICE");

    // The database refuses direct edits too.
    const edit = await accountant.from("invoices").update({ notes: "tamper" }).eq("id", id).select("id");
    expect(edit.error?.message ?? "").toMatch(/Only draft invoices can be edited/);
  });
});

test.describe("operations staff: no invoice access", () => {
  test.use({ storageState: storageStatePath("ops") });

  test("is denied every invoice screen, even by direct URL", async ({ page }) => {
    const someId = "00000000-0000-4000-8000-000000000000";
    for (const path of ["/invoices", "/invoices/new", `/invoices/${someId}`, `/invoices/${someId}/edit`, `/invoices/${someId}/preview`]) {
      await page.goto(path);
      await expect(page.getByText(ACCESS_DENIED), path).toBeVisible();
    }
  });

  test("cannot read or draft invoices through the API", async () => {
    const ops = await signedIn(USERS.ops);
    const read = await ops.from("invoices").select("id");
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);
    const company = await ops.from("companies").select("id").eq("name", COMPANY_A).single();
    const client = await ops.from("clients").select("id").eq("name", CLIENT_ALPHA).single();
    const insert = await ops.from("invoices").insert({ company_id: company.data!.id, client_id: client.data!.id });
    expect(insert.error).not.toBeNull();
  });
});

test.describe("client portal user: drafts are never exposed", () => {
  test.use({ storageState: storageStatePath("client") });

  test("is kept out of the staff invoice screens", async ({ page }) => {
    await page.goto("/invoices");
    await expect(page).toHaveURL(/\/portal/);
    await page.goto("/invoices/new");
    await expect(page).toHaveURL(/\/portal/);
  });

  test("cannot read invoices (including drafts) through the API", async () => {
    const client = await signedIn(USERS.client);
    const { data, error } = await client.from("invoices").select("id, status");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});
