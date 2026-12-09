import { expect, test } from "@playwright/test";

import { storageStatePath } from "./support";

/** Vessel Schedules filters: shipping line, search by line name, views, cut-offs. */
test.describe("vessel schedule filters", () => {
  test.use({ storageState: storageStatePath("admin") });

  test("finds vessels by shipping line (dropdown or typed name) and by view", async ({ page, isMobile }) => {
    test.skip(isMobile, "imports shared data; run once");
    const n = Date.now() % 1_000_000;
    const lineA = `E2E Line A ${n}`;
    const shipA = `E2E ALPHA SHIP ${n}`;
    const shipB = `E2E BRAVO SHIP ${n}`;
    const eta = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 16).replace("T", " ");
    const etd = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 16).replace("T", " ");

    await page.goto("/vessels/import");
    await page.getByLabel("CSV file").setInputFiles({
      name: "schedules.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `vessel_name,voyage_number,port,eta,etd,shipping_line\n${shipA},11W,Tema,${eta},${etd},${lineA}\n${shipB},22E,Tema,${eta},${etd},E2E Line B ${n}\n`,
      ),
    });
    await page.getByRole("button", { name: "Import schedules" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Imported 2 new" })).toBeVisible();

    const table = page.getByRole("table", { name: "Vessel schedules" });

    // Default "Current" view shows both upcoming vessels.
    await page.goto(`/vessels?q=${encodeURIComponent(`SHIP ${n}`)}`);
    await expect(page.getByLabel("Time window")).toHaveValue("current");
    await expect(table).toContainText(shipA);
    await expect(table).toContainText(shipB);

    // Typing the shipping line's name finds its vessels, even though the vessel name differs.
    await page.getByLabel("Search schedules").fill(lineA);
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(table).toContainText(shipA);
    await expect(table).not.toContainText(shipB);

    // Shipping line dropdown.
    await page.getByLabel("Search schedules").fill(`SHIP ${n}`);
    await page.getByLabel("Shipping line").selectOption({ label: lineA });
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/line=[0-9a-f-]{36}/);
    await expect(table).toContainText(shipA);
    await expect(table).not.toContainText(shipB);

    // Not departed yet, so not in the "Departed" view.
    await page.getByLabel("Time window").selectOption("past");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("No vessels match these filters")).toBeVisible();

    // Cut-off filter: these vessels have no gate closing time.
    await page.goto(`/vessels?q=${encodeURIComponent(`SHIP ${n}`)}&gate=48h`);
    await expect(page.getByRole("checkbox", { name: "Gate closes within 48 hours" })).toBeChecked();
    await expect(page.getByText("No vessels match these filters")).toBeVisible();
    await page.getByRole("link", { name: "Clear" }).click();
    await expect(page).toHaveURL(/\/vessels$/);
  });

  test("filters render on every screen size", async ({ page }) => {
    await page.goto("/vessels");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vessel Schedules");
    await expect(page.getByLabel("Shipping line")).toBeVisible();
    await expect(page.getByLabel("Status at port")).toBeVisible();
    await expect(page.getByTestId("vessel-count")).toBeVisible();
  });
});
