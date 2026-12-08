import { expect, test } from "@playwright/test";

import { storageStatePath } from "./support";

test.use({ storageState: storageStatePath("admin") });

test("root redirects to the dashboard with a single h1", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Management Dashboard");
});

test("dashboard KPIs are honest about missing data", async ({ page }) => {
  await page.goto("/dashboard");
  // Shipments are not built yet: no figure may be shown for them.
  await expect(page.locator('[data-kpi="awaiting"]').first()).toBeVisible();
  await expect(page.getByText("Awaiting operational data").first()).toBeVisible();
});

test("unbuilt modules show an honest empty state, not mock data", async ({ page }) => {
  await page.goto("/documents");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Documents");
  await expect(page.getByText("is not available yet")).toBeVisible();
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
    expect(href).toMatch(/^\/(tasks|containers|shipments)/);
  }
});
