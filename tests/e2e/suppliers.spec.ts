import { expect, test } from "@playwright/test";

import { storageStatePath } from "./support";

/**
 * Supplier bills and payments: the accountant adds a supplier, records two
 * bills owed to it, pays part, sees what is still owed, and reverses the
 * payment. Operational staff cannot open Suppliers.
 */

const ghs = (n: number) => new RegExp(`GH(S|₵)\\s?${n.toLocaleString("en-GB", { minimumFractionDigits: 2 })}`);

test.describe("accountant", () => {
  test.use({ storageState: storageStatePath("accountant") });

  test("adds a supplier, records bills, pays part and reverses the payment", async ({ page, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    test.setTimeout(90_000);
    const name = `E2E Haulier ${Date.now()}`;

    await page.goto("/suppliers");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suppliers");
    const add = page.getByRole("form", { name: "Add a supplier" });
    await add.getByLabel(/^Name/).fill(name);
    await add.getByLabel("Type").selectOption("haulier");
    await add.getByLabel("Payment terms (days)").fill("30");
    await add.getByRole("button", { name: "Add supplier" }).click();
    await expect(page.getByText(`${name} added.`)).toBeVisible();

    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByTestId("supplier-owed")).toContainText(ghs(0));

    // Two bills owed to the supplier.
    const bill = page.getByRole("form", { name: `Record a bill from ${name}` });
    for (const [description, amount] of [
      ["Haulage to Tema", "1000"],
      ["Haulage to Kumasi", "600"],
    ] as const) {
      await bill.getByLabel(/^Category/).selectOption({ index: 1 });
      await bill.getByLabel(/^Description/).fill(description);
      await bill.getByLabel(/^Amount/).fill(amount);
      await expect(bill.getByLabel(new RegExp(`^Owed to ${name}`))).toBeChecked();
      await bill.getByRole("button", { name: "Record bill" }).click();
      await expect(page.getByText(/Bill EXPN-\d{4}-\d+ recorded: owed to the supplier/)).toBeVisible();
    }
    await expect(page.getByTestId("supplier-bill")).toHaveCount(2);
    await expect(page.getByTestId("supplier-owed")).toContainText(ghs(1600));

    // Pay 1,200: the older bill is covered, the newer one is part paid.
    const pay = page.getByRole("form", { name: "Pay this supplier" });
    await pay.getByLabel(/^Amount/).fill("1200");
    await pay.getByLabel(/^Method/).selectOption("bank_transfer");
    await pay.getByLabel(/^Paid from/).selectOption({ index: 1 });
    await pay.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByText(/Payment PAY-\d{4}-\d+ recorded/)).toBeVisible();
    await expect(page.getByTestId("supplier-owed")).toContainText(ghs(400));
    await expect(page.getByTestId("supplier-bill").filter({ hasText: "Haulage to Tema" })).toContainText("Paid");
    await expect(page.getByTestId("supplier-bill").filter({ hasText: "Haulage to Kumasi" })).toContainText("Part paid");

    // The list shows the balance too.
    await page.goto(`/suppliers?view=owed&q=${encodeURIComponent(name)}`);
    await expect(page.getByTestId("supplier-row").filter({ hasText: name })).toContainText(ghs(400));

    // Reverse the payment: everything is owed again.
    await page.getByRole("link", { name }).click();
    const payment = page.getByTestId("supplier-payment").first();
    await payment.locator("summary", { hasText: "Reverse this payment" }).click();
    await payment.getByLabel(/^Reason to reverse/).fill("Paid to the wrong supplier");
    await payment.getByRole("button", { name: "Reverse" }).click();
    await expect(page.getByText("Payment reversed.")).toBeVisible();
    await expect(page.getByTestId("supplier-owed")).toContainText(ghs(1600));
  });
});

test.describe("operations staff", () => {
  test.use({ storageState: storageStatePath("ops") });

  test("cannot open Suppliers", async ({ page }) => {
    await page.goto("/suppliers");
    await expect(page.getByText("You do not have permission to view this page")).toBeVisible();
  });
});
