import { expect, test, type Browser, type Page } from "@playwright/test";

import { SEEDED_EXPORT_COMMODITY, randomContainerNumber, storageStatePath } from "./support";

/**
 * Containers and documents are shared with the client (owner decision
 * 2026-12-10): staff record a container and upload a document on the seeded
 * export; the client sees both in the portal, downloads the document and the
 * container list (PDF). Staff can download the same container list.
 */

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

async function as(browser: Browser, user: "admin" | "client" | "ops"): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(user) });
  return context.newPage();
}

test("the client sees the shipment's containers and documents", async ({ browser, isMobile }) => {
  test.skip(isMobile, "creates data; run once");
  test.setTimeout(90_000);
  const container = randomContainerNumber("PTL");
  const title = `E2E packing list ${Date.now()}`;

  // Staff: record a container at the depot and upload a document.
  const admin = await as(browser, "admin");
  await admin.goto("/depot?q=Cocoa%20beans");
  await admin.getByTestId("depot-case").filter({ hasText: SEEDED_EXPORT_COMMODITY }).first().click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText(/^CFG-EXP-/);
  await expect(admin).toHaveURL(/[?&]case=[0-9a-f-]{36}/);
  const shipmentId = new URL(admin.url()).searchParams.get("case")!;
  const entry = admin.getByRole("form", { name: "Record a container" });
  await entry.getByLabel(/^Container number/).fill(container);
  await entry.getByLabel(/^Size and type/).selectOption("40HC");
  await entry.getByLabel("Seal number").fill("SL-PORTAL-1");
  await entry.getByRole("button", { name: "Record container" }).click();
  await expect(admin.getByText(`${container} recorded.`)).toBeVisible();

  await admin.goto("/documents");
  const shipment = admin.getByLabel("Shipment", { exact: true });
  await shipment.selectOption(shipmentId);
  await admin.getByLabel("Document type", { exact: true }).selectOption("packing_list");
  await admin.getByLabel("Title", { exact: true }).fill(title);
  await admin.locator('input[type="file"]').setInputFiles({ name: "packing-list.pdf", mimeType: "application/pdf", buffer: PDF });
  await admin.getByRole("button", { name: "Upload document" }).click();
  await expect(admin.getByText("Document uploaded.")).toBeVisible();

  // A second, internal document: the tick box is unticked.
  const internal = `E2E haulier cost note ${Date.now()}`;
  await admin.goto("/documents");
  await admin.getByLabel("Shipment", { exact: true }).selectOption(shipmentId);
  await admin.getByLabel("Document type", { exact: true }).selectOption("other");
  await admin.getByLabel("Title", { exact: true }).fill(internal);
  await admin.locator('input[type="file"]').setInputFiles({ name: "cost.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(admin.getByLabel("Client can see this document")).toBeChecked();
  await admin.getByLabel("Client can see this document").uncheck();
  await admin.getByRole("button", { name: "Upload document" }).click();
  await expect(admin.getByText("It is internal: the client cannot see it.")).toBeVisible();

  // Staff download the container list from the case file.
  await admin.goto(`/shipments/${shipmentId}?tab=containers`);
  await expect(admin.getByText("The client sees the container numbers in their portal.")).toBeVisible();
  const staffPdf = await admin.request.get(`/api/shipments/${shipmentId}/containers`);
  expect(staffPdf.status()).toBe(200);
  expect(staffPdf.headers()["content-type"]).toBe("application/pdf");
  const staffBody = (await staffPdf.body()).toString("latin1");
  expect(staffBody).toContain("CONTAINER LIST");
  expect(staffBody).toContain(container);
  await admin.context().close();

  // Client: portal shipment page.
  const client = await as(browser, "client");
  await client.goto("/portal");
  await client.getByTestId("portal-shipment").filter({ hasText: SEEDED_EXPORT_COMMODITY }).getByRole("link", { name: "Containers and documents" }).click();
  await expect(client).toHaveURL(new RegExp(`/portal/shipments/${shipmentId}$`));
  await expect(client.getByTestId("portal-container").filter({ hasText: container })).toContainText("SL-PORTAL-1");
  const doc = client.getByTestId("portal-document").filter({ hasText: title });
  await expect(doc).toContainText("Packing list");
  await expect(client.getByTestId("portal-document").filter({ hasText: internal })).toHaveCount(0);
  const href = await doc.getByRole("link").getAttribute("href");
  expect(href).toMatch(/^\/api\/portal\/documents\/[0-9a-f-]{36}$/);
  const download = await client.request.get(href!, { maxRedirects: 0 });
  expect([302, 303, 307]).toContain(download.status());

  const clientPdf = await client.request.get(`/api/portal/shipments/${shipmentId}/containers`);
  expect(clientPdf.status()).toBe(200);
  expect((await clientPdf.body()).toString("latin1")).toContain(container);

  // Staff share the internal document from the case file; the client then sees it.
  const staff = await as(browser, "admin");
  await staff.goto(`/shipments/${shipmentId}?tab=documents`);
  const row = staff.getByRole("list", { name: "Documents" }).getByRole("listitem").filter({ hasText: internal });
  await expect(row).toContainText("Internal");
  await row.getByRole("button", { name: `Share with client: ${internal}` }).click();
  await expect(row).toContainText("Client can see");
  await staff.context().close();
  await client.reload();
  await expect(client.getByTestId("portal-document").filter({ hasText: internal })).toBeVisible();

  // The portal routes refuse anything that is not the client's.
  expect((await client.request.get(`/api/shipments/${shipmentId}/containers`)).status()).toBe(404);
  expect((await client.request.get("/api/portal/documents/00000000-0000-4000-8000-000000000000", { maxRedirects: 0 })).status()).toBe(404);
  await client.context().close();

  // Staff cannot use the client routes.
  const ops = await as(browser, "ops");
  expect((await ops.request.get(`/api/portal/shipments/${shipmentId}/containers`)).status()).toBe(404);
  expect((await ops.request.get(`/api/shipments/${shipmentId}/containers`)).status()).toBe(200);
  await ops.context().close();
});

test.describe("another company", () => {
  test.use({ storageState: storageStatePath("admin") });

  test("an unknown shipment's container list is not found", async ({ page }) => {
    expect((await page.request.get("/api/shipments/00000000-0000-4000-8000-000000000000/containers")).status()).toBe(404);
  });
});
