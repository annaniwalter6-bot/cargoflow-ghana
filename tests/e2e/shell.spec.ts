import { expect, test } from "@playwright/test";

import { storageStatePath } from "./support";

test.use({ storageState: storageStatePath("admin") });

test("root redirects to the dashboard with a single h1", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Management Dashboard");
});

test("dashboard KPIs are honest: a real figure or an explicit awaiting-data label", async ({ page }) => {
  await page.goto("/dashboard");
  const kpis = page.locator("[data-kpi]");
  await expect(kpis.first()).toBeVisible();
  for (const kpi of await kpis.all()) {
    if ((await kpi.getAttribute("data-kpi")) === "awaiting") await expect(kpi).toContainText("Awaiting operational data");
    else await expect(kpi.locator("p.tabular")).not.toHaveText("—");
  }
});

test("every sidebar module opens a real page (no placeholders left)", async ({ page }) => {
  for (const path of ["/reports", "/finance", "/depot"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("is not available yet")).toHaveCount(0);
  }
});

test("unknown routes return 404", async ({ page }) => {
  const res = await page.goto("/definitely-not-a-module");
  expect(res?.status()).toBe(404);
});

test("sidebar collapses on desktop", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop-only interaction");
  await page.goto("/dashboard");
  const sidebar = page.locator('[data-slot="sidebar"]').first();
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  await page.locator("#sidebar-toggle").click();
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");
});

test("sidebar opens as a drawer on mobile", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile-only interaction");
  await page.goto("/dashboard");
  await page.locator("#sidebar-toggle").click();
  await expect(page.getByRole("link", { name: "Shipments" })).toBeVisible();
});

test("notifications show real alerts or an honest empty state", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(page.getByText("Alerts", { exact: true })).toBeVisible();
  // Either the "nothing to report" state, or alert links into real records.
  await expect(page.getByText("No notifications").or(page.getByRole("list", { name: "Alerts" }))).toBeVisible();
  const items = page.getByRole("list", { name: "Alerts" }).getByRole("link");
  for (const href of await items.evaluateAll((els) => els.map((e) => e.getAttribute("href")))) {
    expect(href).toMatch(/^\/(tasks|containers|shipments|bookings)/);
  }
});
