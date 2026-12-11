import { expect, test } from "@playwright/test";

import { storageStatePath } from "./support";

/** Email alerts preference on My profile (sending is covered by pgTAP + unit tests; CI has no email key). */
test.describe("email alerts preference", () => {
  test.use({ storageState: storageStatePath("admin") });

  test("staff can switch email alerts off and on", async ({ page, isMobile }) => {
    test.skip(isMobile, "changes a preference; run once");
    await page.goto("/profile#alerts");
    const form = page.getByRole("form", { name: "Email alerts" });
    const box = form.getByLabel(/Email me alerts/);
    await expect(box).toBeChecked();
    await box.uncheck();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Email alerts are off.")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("form", { name: "Email alerts" }).getByLabel(/Email me alerts/)).not.toBeChecked();
    await page.getByRole("form", { name: "Email alerts" }).getByLabel(/Email me alerts/).check();
    await page.getByRole("form", { name: "Email alerts" }).getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Email alerts are on.")).toBeVisible();
  });

  test("the alerts endpoint refuses calls without the secret", async ({ request }) => {
    expect((await request.get("/api/cron/alerts")).status()).toBe(401);
    expect((await request.get("/api/cron/alerts", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  });
});
