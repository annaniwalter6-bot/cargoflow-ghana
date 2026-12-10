import { expect, test, type Page } from "@playwright/test";

import { CLIENT_ALPHA, CLIENT_BETA, CLIENT_OTHER_TENANT, gotoSettled, storageStatePath } from "./support";

const ACCESS_DENIED = "You do not have permission to view this page";

/** Opens the dashboard with the navigation visible (drawer on mobile). */
async function navLinks(page: Page, isMobile: boolean) {
  await page.goto("/dashboard");
  if (isMobile) await page.locator("#sidebar-toggle").click();
  // Module names are unique on the dashboard, so the page is a safe scope.
  return page;
}

test.describe("operations staff", () => {
  test.use({ storageState: storageStatePath("ops") });

  test("does not see finance or administration in the navigation", async ({ page, isMobile }) => {
    const nav = await navLinks(page, isMobile);
    await expect(nav.getByRole("link", { name: "Shipments", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Expenses", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Invoices", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Reports", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "System Administration", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Audit Log", exact: true })).toHaveCount(0);
  });

  test("is shown Access denied on finance and admin pages, even by direct URL", async ({ page }) => {
    for (const path of ["/finance", "/invoices", "/reports", "/admin", "/audit", "/clients/new"]) {
      await gotoSettled(page, path);
      await expect(page.getByText(ACCESS_DENIED), path).toBeVisible();
    }
  });

  test("sees no financial KPIs on the dashboard", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Operations", level: 2 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Finance", level: 2 })).toHaveCount(0);
  });

  test("can view clients but not create them", async ({ page }) => {
    await page.goto("/clients");
    await expect(page.getByRole("cell", { name: CLIENT_ALPHA })).toBeVisible();
    await expect(page.getByRole("link", { name: "New client" })).toHaveCount(0);
  });
});

test.describe("accountant", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("sees finance in the navigation and can open it", async ({ page, isMobile }) => {
    const nav = await navLinks(page, isMobile);
    await expect(nav.getByRole("link", { name: "Expenses", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Invoices", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "System Administration", exact: true })).toHaveCount(0);

    await page.goto("/finance");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Expenses");
    await expect(page.getByText(ACCESS_DENIED)).toHaveCount(0);
  });

  test("sees live finance KPIs from recorded data", async ({ page }) => {
    await page.goto("/dashboard");
    const finance = page.locator("section").filter({ has: page.getByRole("heading", { name: "Finance", level: 2 }) });
    await expect(finance).toBeVisible();
    await expect(finance.locator('[data-kpi="live"]').filter({ hasText: "Outstanding receivables" })).toBeVisible();
    await expect(finance.getByText("Awaiting operational data")).toHaveCount(0);
  });

  test("cannot open administration or the audit log", async ({ page }) => {
    for (const path of ["/admin", "/audit"]) {
      await page.goto(path);
      await expect(page.getByText(ACCESS_DENIED), path).toBeVisible();
    }
  });
});

test.describe("super administrator", () => {
  test.use({ storageState: storageStatePath("admin") });

  test("sees team members, roles and the audit log", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("System Administration");
    await expect(page.getByRole("table", { name: "Team members" })).toContainText("Esi Admin");
    await expect(page.getByRole("table", { name: "Staff roles" })).toContainText("Managing Director");

    await page.goto("/audit");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Audit Log");
    // The page lists the latest 100 entries; with many E2E specs writing in parallel the
    // setup's "Signed in" rows can fall off that window, so check for a real, attributed row instead.
    const audit = page.getByRole("table", { name: "Audit log entries" });
    await expect(audit).toContainText(/\d{2} \w{3} \d{4}, \d{2}:\d{2}/);
    await expect(audit).toContainText(/Esi Admin|Kwame Accounts|Yaw Operations/);
  });
});

test.describe("client portal user", () => {
  test.use({ storageState: storageStatePath("client") });

  test("is kept in the portal and away from staff pages", async ({ page }) => {
    for (const path of ["/dashboard", "/clients", "/finance", "/admin", "/profile"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/portal$/);
    }
  });

  test("sees only their own client record", async ({ page }) => {
    await page.goto("/portal");
    await expect(page.getByText("Client portal").first()).toBeVisible();
    const cards = page.getByTestId("portal-client");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText(CLIENT_ALPHA);
    await expect(page.getByText(CLIENT_BETA)).toHaveCount(0);
    await expect(page.getByText(CLIENT_OTHER_TENANT)).toHaveCount(0);
  });
});
