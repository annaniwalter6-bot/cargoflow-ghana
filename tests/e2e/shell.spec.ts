import { expect, test } from "@playwright/test";

test("root redirects to the dashboard with a single h1", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Management Dashboard");
});

test("unbuilt modules show an honest empty state, not mock data", async ({ page }) => {
  await page.goto("/shipments");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shipments");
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
