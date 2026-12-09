import { expect, test, type Page } from "@playwright/test";

import { SEEDED_IMPORT_COMMODITY, storageStatePath } from "./support";

/**
 * Customs & Port: record an ICUMS declaration, a permit and release dates on a
 * case file, then see the stage on /compliance. Import officers only view
 * (owner decision: documentation officers, managing directors and admins edit).
 */

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Opens the seeded import's Customs & port tab; returns the case path. */
async function openSeededImport(page: Page): Promise<string> {
  await page.goto(`/shipments?q=${encodeURIComponent(SEEDED_IMPORT_COMMODITY.slice(4, 15))}`);
  const href = (await page.getByRole("row").filter({ hasText: SEEDED_IMPORT_COMMODITY }).getByRole("link").first().getAttribute("href"))!;
  const casePath = href.split("?")[0]!;
  await page.goto(`${casePath}?tab=customs`);
  return casePath;
}

test.describe("customs & port", () => {
  test.use({ storageState: storageStatePath("admin") });

  test("declaration, permit and release dates move the stage", async ({ page, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const number = `E2E${Date.now()}`;
    const casePath = await openSeededImport(page);
    const panel = page.getByTestId("customs-panel");
    await expect(panel).toBeVisible();

    // Declaration: lodging needs the ICUMS number.
    const addDecl = panel.locator("details", { hasText: "Add a declaration" });
    await addDecl.locator("summary").click();
    await addDecl.getByLabel("Status").selectOption("lodged");
    await addDecl.getByRole("button", { name: "Add declaration" }).click();
    await expect(addDecl.getByText("Please correct the highlighted fields.")).toBeVisible();
    await expect(addDecl.getByText("Enter the ICUMS declaration number once it is lodged")).toBeVisible();
    await addDecl.getByLabel("ICUMS declaration number").fill(number);
    await addDecl.getByRole("button", { name: "Add declaration" }).click();
    const decls = panel.getByRole("list", { name: "Customs declarations" });
    await expect(decls).toContainText(number);
    await expect(decls).toContainText("Lodged");

    // Permit: FDA approved, expiring soon.
    const addPermit = panel.locator("details", { hasText: "Add a permit or certificate" });
    await addPermit.locator("summary").click();
    await expect(addPermit.getByLabel("Issuing agency")).toHaveValue("Food and Drugs Authority");
    await addPermit.getByLabel("Permit number").fill(`FDA-${number}`);
    await addPermit.getByLabel("Status").selectOption("approved");
    await addPermit.getByLabel("Expires on").fill(iso(new Date(Date.now() + 10 * 86_400_000)));
    await addPermit.getByRole("button", { name: "Add permit" }).click();
    const permits = panel.getByRole("list", { name: "Permits" });
    await expect(permits).toContainText("FDA permit");
    await expect(permits).toContainText("Approved");

    // Release: customs release date.
    await panel.getByLabel("Customs release").fill(iso(new Date()));
    await panel.getByRole("button", { name: "Save release dates" }).click();
    await expect(panel.getByText("Release dates saved.")).toBeVisible();
    await expect(panel.getByText("Released by customs").first()).toBeVisible();

    // Overview page.
    await page.goto(`/compliance?q=${number}`);
    const table = page.getByRole("table", { name: /customs and release/ });
    await expect(table).toContainText(number);
    await expect(table).toContainText("Released by customs");
    await page.goto("/compliance?stage=released");
    await expect(page.getByRole("link", { name: /^Released/ })).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("list", { name: "Permits needing attention" })).toContainText("FDA permit");

    // Edit the declaration status from the case file.
    await page.goto(`${casePath}?tab=customs`);
    await panel.getByRole("button", { name: `Edit ${number}` }).click();
    const editForm = panel.locator("form", { has: page.getByRole("button", { name: "Save declaration" }) });
    await editForm.getByLabel("Status").selectOption("query");
    await editForm.getByLabel("Query from customs").fill("Confirm HS code");
    await editForm.getByRole("button", { name: "Save declaration" }).click();
    await expect(decls).toContainText("Query raised");
    await expect(decls).toContainText("Confirm HS code");
  });
});

test.describe("import officer", () => {
  test.use({ storageState: storageStatePath("imp") });

  test("can view customs records but not change them", async ({ page }) => {
    await openSeededImport(page);
    const panel = page.getByTestId("customs-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByText("Kept up to date by the documentation team.")).toBeVisible();
    await expect(panel.getByText("Add a declaration")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Save release dates" })).toHaveCount(0);
  });
});

test.describe("operations staff", () => {
  test.use({ storageState: storageStatePath("ops") });

  test("see the Customs & Port overview", async ({ page }) => {
    await page.goto("/compliance");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Customs & Port");
    await expect(page.getByRole("navigation", { name: "Customs stages" })).toBeVisible();
  });
});
