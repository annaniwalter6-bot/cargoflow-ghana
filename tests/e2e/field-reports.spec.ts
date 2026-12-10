import { expect, test, type Browser, type Page } from "@playwright/test";

import { SEEDED_EXPORT_COMMODITY, randomContainerNumber, storageStatePath } from "./support";

/**
 * Phase 5 steps 4–8 end to end on the seeded export:
 * field officer (Operations Staff) records a container and its weight at the
 * depot → documentation (administrator) submits and verifies the VGM and the
 * shipping instruction → accountant records a shipment expense → the PDF report
 * and the CEO overview / season report show it. Access rules are checked too.
 */

async function as(browser: Browser, user: "admin" | "accountant" | "ops"): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(user) });
  return context.newPage();
}

/** Opens the seeded export's case file and returns its id. */
async function seededExportId(page: Page): Promise<string> {
  await page.goto(`/shipments?q=${encodeURIComponent(SEEDED_EXPORT_COMMODITY.slice(4, 15))}`);
  await page.getByRole("row").filter({ hasText: SEEDED_EXPORT_COMMODITY }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^CFG-EXP-/);
  return new URL(page.url()).pathname.split("/")[2]!;
}

test("depot entry, VGM, paperwork, expenses and reports", async ({ browser, isMobile }) => {
  test.skip(isMobile, "creates data; run once");
  test.setTimeout(120_000);
  const container = randomContainerNumber("FLD");
  const expense = `E2E Haulage to Tema ${Date.now()}`;

  // 1. Field officer at the depot.
  const field = await as(browser, "ops");
  await field.goto("/depot?q=Cocoa%20beans");
  await expect(field.getByRole("heading", { level: 1 })).toHaveText("Depot Entry");
  await field.getByTestId("depot-case").filter({ hasText: SEEDED_EXPORT_COMMODITY }).first().click();
  await expect(field.getByRole("heading", { level: 1 })).toHaveText(/^CFG-EXP-/);
  const entry = field.getByRole("form", { name: "Record a container" });
  await expect(entry.getByLabel("Movement")).toHaveValue("empty_collected");
  await entry.getByLabel(/^Container number/).fill("MSCU1234567");
  await entry.getByLabel(/^Size and type/).selectOption("40HC");
  await entry.getByRole("button", { name: "Record container" }).click();
  await expect(entry.getByText("Not a valid ISO 6346 container number", { exact: false })).toBeVisible();
  await entry.getByLabel(/^Container number/).fill(container.toLowerCase());
  await entry.getByLabel("Seal number").fill("SL-E2E-1");
  await entry.getByRole("button", { name: "Record container" }).click();
  await expect(field.getByText(`${container} recorded.`)).toBeVisible();
  await expect(entry.getByLabel(/^Container number/)).toHaveValue("");
  const box = field.getByTestId("depot-container").filter({ hasText: container });
  await expect(box).toContainText("SL-E2E-1");
  await expect(box).toContainText("Empty container collected");
  await box.getByLabel(/^Gross weight/).fill("27,450.5");
  await box.getByRole("button", { name: "Save weight" }).click();
  await expect(box.getByText("Weight saved.")).toBeVisible();
  await expect(box).toContainText("VGM not submitted");

  // Field officers see no expenses, and no reports.
  const shipmentId = await seededExportId(field);
  await expect(field.getByRole("navigation", { name: "Case sections" }).getByRole("link", { name: /^Expenses/ })).toHaveCount(0);
  await expect(field.getByRole("link", { name: "Report (PDF)" })).toHaveCount(0);
  expect((await field.request.get(`/api/shipments/${shipmentId}/report`)).status()).toBe(404);
  await field.context().close();

  // 2. Documentation: VGM and shipping instruction.
  const admin = await as(browser, "admin");
  await admin.goto(`/shipments/${shipmentId}?tab=paperwork`);
  const vgm = admin.getByTestId("vgm-container").filter({ hasText: container });
  await expect(vgm).toContainText("27,450.5 kg");
  await vgm.locator("summary", { hasText: "Update VGM" }).click();
  await vgm.getByLabel("VGM status").selectOption("submitted");
  await vgm.getByRole("button", { name: "Save VGM" }).click();
  await expect(vgm.getByText("Enter the name of the person signing the VGM")).toBeVisible();
  await vgm.getByLabel("Signatory (shipper)").fill("Ama Mensah");
  await vgm.getByRole("button", { name: "Save VGM" }).click();
  await expect(vgm.getByText("VGM saved.")).toBeVisible();
  await expect(vgm).toContainText("Submitted");
  await vgm.getByLabel("VGM status").selectOption("accepted");
  await vgm.getByRole("button", { name: "Save VGM" }).click();
  await expect(vgm.getByText("Verified").first()).toBeVisible();

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Accra" });
  await admin.locator("summary", { hasText: "Update paperwork" }).click();
  await admin.getByLabel("Shipping instruction sent").fill(today);
  await admin.getByLabel("SI reference").fill("SI-E2E-1");
  await admin.getByRole("button", { name: "Save paperwork" }).click();
  await expect(admin.getByText("Shipping-line paperwork saved.")).toBeVisible();
  await expect(admin.getByTestId("paperwork-step").first()).not.toContainText("Not yet");

  // 3. Accountant: expense on the case.
  const acc = await as(browser, "accountant");
  await acc.goto(`/shipments/${shipmentId}?tab=expenses`);
  await expect(acc.getByRole("region", { name: "Profit for this shipment" })).toBeVisible();
  const form = acc.getByRole("form", { name: "Record an expense" });
  if (!(await form.isVisible())) await acc.locator("summary", { hasText: "Record an expense for this shipment" }).click();
  await form.getByLabel(/^Category/).selectOption({ index: 1 });
  await form.getByLabel(/^Description/).fill(expense);
  await form.getByLabel(/^Amount/).fill("400");
  const disbursement = form.getByLabel("Paid on behalf of the client");
  if (await disbursement.isChecked()) await disbursement.uncheck();
  await form.getByLabel(/^Paid from/).selectOption({ index: 1 });
  await form.getByRole("button", { name: "Record expense" }).click();
  await expect(acc.getByText(/Expense EXPN-\d{4}-\d{5} recorded/)).toBeVisible();
  await expect(acc.getByTestId("expense").filter({ hasText: expense })).toContainText("Shipment cost");
  await acc.goto(`/finance?q=${encodeURIComponent(expense.slice(4, 24))}`);
  await expect(acc.getByRole("heading", { level: 1 })).toHaveText("Expenses");
  await expect(acc.getByTestId("expense").filter({ hasText: expense })).toBeVisible();
  await acc.context().close();

  // 4. Reports: the PDF and the CEO overview.
  const pdf = await admin.request.get(`/api/shipments/${shipmentId}/report`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const body = (await pdf.body()).toString("latin1");
  expect(body.startsWith("%PDF-")).toBe(true);
  expect(body).toContain(container);
  expect(body).toContain("FINANCIAL SUMMARY");
  const opsOnly = (await (await admin.request.get(`/api/shipments/${shipmentId}/report?finance=0`)).body()).toString("latin1");
  expect(opsOnly).not.toContain("FINANCIAL SUMMARY");

  await admin.goto("/reports");
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("Reports");
  const live = admin.getByTestId("live-shipment").filter({ hasText: SEEDED_EXPORT_COMMODITY });
  await expect(live).toContainText("VGM");
  await admin.getByRole("link", { name: "Season report" }).click();
  await expect(admin.getByTestId("season-range")).toContainText("This year");
  await expect(admin.getByRole("list", { name: "Shipments per month" })).toBeVisible();
  await expect(admin.getByTestId("season-finance")).toContainText("Forwarding revenue");
  await admin.getByRole("link", { name: "Last year" }).click();
  await expect(admin.getByTestId("season-range")).toContainText("Last year");
  await admin.context().close();
});

test.describe("accountant", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("cannot record containers at the depot", async ({ page }) => {
    await page.goto("/depot");
    await expect(page.getByText("You do not have permission to view this page")).toBeVisible();
  });
});

test.describe("operations staff", () => {
  test.use({ storageState: storageStatePath("ops") });

  test("sees Depot Entry in the navigation but not Reports or Expenses", async ({ page, isMobile }) => {
    await page.goto("/dashboard");
    if (isMobile) await page.locator("#sidebar-toggle").click();
    await expect(page.getByRole("link", { name: "Depot Entry", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reports", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Expenses", exact: true })).toHaveCount(0);
  });
});
