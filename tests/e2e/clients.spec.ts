import { expect, test } from "@playwright/test";

import { CLIENT_ALPHA, CLIENT_BETA, CLIENT_OTHER_TENANT, storageStatePath } from "./support";

test.use({ storageState: storageStatePath("admin") });

test("lists only the company's own clients (tenant isolation)", async ({ page }) => {
  await page.goto("/clients");
  const table = page.getByRole("table", { name: "Clients" });
  await expect(table).toContainText(CLIENT_ALPHA);
  await expect(table).toContainText(CLIENT_BETA);
  await expect(table).not.toContainText(CLIENT_OTHER_TENANT);
});

test("search and status filters are applied through the URL", async ({ page }) => {
  await page.goto("/clients");
  await page.getByRole("searchbox", { name: "Search" }).fill("Alpha");
  await expect(page).toHaveURL(/[?&]q=Alpha/);
  const table = page.getByRole("table", { name: "Clients" });
  await expect(table).toContainText(CLIENT_ALPHA);
  await expect(table).not.toContainText(CLIENT_BETA);

  await page.goto("/clients?status=inactive&q=E2E%20Client");
  await expect(page.getByText("No clients match these filters")).toBeVisible();

  // Filter syntax injection is neutralised, not interpreted.
  await page.goto(`/clients?q=${encodeURIComponent("x,company_id.neq.00000000-0000-0000-0000-000000000000")}`);
  await expect(page.getByText("No clients match these filters")).toBeVisible();
});

test("creates a client and rejects a duplicate client code", async ({ page }, testInfo) => {
  const code = `E2E-${testInfo.project.name.slice(0, 3).toUpperCase()}-${Date.now() % 1_000_000}`;
  const name = `E2E Created ${code}`;

  await page.goto("/clients");
  await page.getByRole("link", { name: "New client" }).click();
  await expect(page).toHaveURL(/\/clients\/new$/);

  // Validation errors keep the user's input.
  await page.getByLabel("Client name").fill(name);
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await expect(page.getByLabel("Client name")).toHaveValue(name);

  await page.getByLabel("Email").fill("ops@example.com");
  await page.getByLabel("Client code").fill(code);
  await page.getByLabel("Client type").selectOption("importer");
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(page).toHaveURL(/\/clients\?created=1$/);
  await expect(page.getByRole("status").filter({ hasText: "Client created." })).toBeVisible();
  await expect(page.getByRole("table", { name: "Clients" })).toContainText(name);

  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill(`${name} duplicate`);
  await page.getByLabel("Client code").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(page.getByText("This client code is already used by another client")).toBeVisible();

  // The insert was audited with the acting user.
  await page.goto("/audit");
  await expect(page.getByRole("table", { name: "Audit log entries" })).toContainText("Client created");
});
