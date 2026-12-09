import { expect, test } from "@playwright/test";

import { SEEDED_EXPORT_COMMODITY, storageStatePath } from "./support";

/**
 * Documents register: upload a file to a shipment from /documents, find it by
 * search and filters, download it, and see it on the case file. Operations
 * staff can view but not upload.
 */

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test.describe("documents register", () => {
  test.use({ storageState: storageStatePath("admin") });

  test("upload from the register, find it, download it", async ({ page, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const title = `E2E bill of lading ${Date.now()}`;

    await page.goto("/documents");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Documents");

    const shipment = page.getByLabel("Shipment", { exact: true });
    const option = shipment.locator("option", { hasText: SEEDED_EXPORT_COMMODITY });
    const shipmentId = await option.getAttribute("value");
    const reference = ((await option.textContent()) ?? "").split(" · ")[0]!.trim();
    await shipment.selectOption(shipmentId!);

    await page.getByLabel("Document type", { exact: true }).selectOption("bill_of_lading");
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.locator('input[type="file"]').setInputFiles({ name: "bl.pdf", mimeType: "application/pdf", buffer: PDF });
    await page.getByRole("button", { name: "Upload document" }).click();
    await expect(page.getByText("Document uploaded.")).toBeVisible();

    // Search by the shipment reference finds it.
    await page.goto(`/documents?q=${encodeURIComponent(reference)}`);
    const table = page.getByRole("table", { name: "Documents" });
    await expect(table).toContainText(title);
    await expect(table).toContainText(reference);

    // Type and direction filters.
    await page.goto("/documents?type=bill_of_lading&direction=export");
    await expect(table).toContainText(title);
    await page.goto("/documents?type=permit");
    await expect(page.getByText(title)).toHaveCount(0);
    await page.goto("/documents?direction=import");
    await expect(page.getByText(title)).toHaveCount(0);

    // Download goes through the audited short-lived link.
    await page.goto("/documents?type=bill_of_lading");
    const href = await page.getByRole("link", { name: title }).getAttribute("href");
    expect(href).toMatch(/^\/api\/documents\/[0-9a-f-]{36}$/);
    const res = await page.request.get(href!, { maxRedirects: 0 });
    expect([302, 303, 307]).toContain(res.status());

    // It is on the shipment's case file too.
    await page.goto(`/shipments/${shipmentId}?tab=documents`);
    await expect(page.getByRole("list", { name: "Documents" })).toContainText(title);
  });

  test("search with no match shows an honest empty state", async ({ page }) => {
    await page.goto("/documents?q=nothing-matches-this-xyz");
    await expect(page.getByText("No documents match these filters")).toBeVisible();
  });
});

test.describe("operations staff", () => {
  test.use({ storageState: storageStatePath("ops") });

  test("can view the register but not upload", async ({ page }) => {
    await page.goto("/documents");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Documents");
    await expect(page.getByText("Upload a document")).toHaveCount(0);
  });
});
