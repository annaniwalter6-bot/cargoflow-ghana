import { expect, test, type Page } from "@playwright/test";

import {
  CLIENT_ALPHA,
  CLIENT_BETA,
  SEEDED_EXPORT_COMMODITY,
  SEEDED_IMPORT_COMMODITY,
  USERS,
  formAlert,
  randomContainerNumber,
  storageStatePath,
} from "./support";

const REF_IMPORT = /^CFG-IMP-\d{4}-\d{5}$/;
const REF_EXPORT = /^CFG-EXP-\d{4}-\d{5}$/;

async function bookShipment(page: Page, opts: { direction?: "import" | "export"; client?: string; commodity: string }) {
  await page.goto("/shipments/new");
  if (opts.direction) await page.getByLabel("Direction").selectOption(opts.direction);
  await page.getByLabel(/^Client\*?$/).selectOption({ label: `${opts.client ?? CLIENT_ALPHA} (E2E-${(opts.client ?? CLIENT_ALPHA) === CLIENT_ALPHA ? "ALPHA" : "BETA"})` });
  await page.getByLabel("Commodity").fill(opts.commodity);
  await page.getByRole("button", { name: "Create booking" }).click();
  await expect(page).toHaveURL(/\/shipments\/[0-9a-f-]{36}\?created=1$/);
  return page.url().split("/shipments/")[1]!.split("?")[0]!;
}

/** Opens a section of the case file (Overview, Milestones, Containers …). */
async function openTab(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Case sections" }).getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await expect(page).toHaveURL(new RegExp(`tab=${name.toLowerCase()}`));
}

async function openSeeded(page: Page, commodity: string) {
  await page.goto(`/shipments?q=${encodeURIComponent(commodity.slice(4, 15))}`);
  await page.getByRole("row").filter({ hasText: commodity }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^CFG-(IMP|EXP)-/);
}

test.describe("import officer (direction-scoped)", () => {
  test.use({ storageState: storageStatePath("imp") });

  test("books an import with a CFG-IMP reference and default milestones", async ({ page }) => {
    await page.goto("/shipments/new");
    const directions = await page.getByLabel("Direction").locator("option").allTextContents();
    expect(directions).toEqual(["Import"]);
    await bookShipment(page, { commodity: `E2E Generators ${Date.now()}` });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(REF_IMPORT);
    await expect(page.getByTestId("shipment-status")).toHaveText("Booked");
    await openTab(page, "Milestones");
    await expect(page.getByTestId("milestone")).toHaveCount(11);
    await expect(page.getByTestId("milestone").filter({ hasText: "Customs release obtained" })).toContainText("Required");
    await expect(page.getByTestId("milestone").filter({ hasText: "Duty assessed and paid" })).toContainText("Optional");
  });

  test("can view but not manage an export", async ({ page }) => {
    await openSeeded(page, SEEDED_EXPORT_COMMODITY);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(REF_EXPORT);
    await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0);
    await expect(page.getByText("Only staff who manage export shipments can change the status.")).toBeVisible();
    await openTab(page, "Containers");
    await expect(page.getByRole("button", { name: "Add container" })).toHaveCount(0);
  });
});

test.describe("export officer", () => {
  test.use({ storageState: storageStatePath("exp") });

  test("can only book exports and cannot edit imports", async ({ page }) => {
    await page.goto("/shipments/new");
    expect(await page.getByLabel("Direction").locator("option").allTextContents()).toEqual(["Export"]);
    await openSeeded(page, SEEDED_IMPORT_COMMODITY);
    await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0);
    const url = page.url().split("?")[0]!;
    await page.goto(`${url}/edit`);
    await expect(page.getByText("You do not have permission to view this page")).toBeVisible();
  });
});

test.describe("shipment lifecycle", () => {
  test.use({ storageState: storageStatePath("admin") });

  test("status, milestones, containers, deadlines and history", async ({ page, isMobile }) => {
    test.skip(isMobile, "long data-changing flow; run once");
    test.setTimeout(120_000);
    const commodity = `E2E Lifecycle ${Date.now()}`;
    await bookShipment(page, { direction: "import", commodity });

    // Status: a note is required to put on hold.
    await page.getByLabel("Change status to").selectOption("on_hold");
    await page.getByRole("button", { name: "Update status" }).click();
    await expect(page.getByText("Add a short note explaining why")).toBeVisible();
    await page.getByLabel("Reason (required)").fill("Awaiting duty payment");
    await page.getByRole("button", { name: "Update status" }).click();
    await expect(page.getByTestId("shipment-status")).toHaveText("On hold");

    await page.getByLabel("Change status to").selectOption("in_progress");
    await page.getByRole("button", { name: "Update status" }).click();
    await expect(page.getByTestId("shipment-status")).toHaveText("In progress");

    // Completing is blocked while required milestones are open.
    await page.getByLabel("Change status to").selectOption("completed");
    await page.getByRole("button", { name: "Update status" }).click();
    await expect(formAlert(page).filter({ hasText: "All required milestones must be completed first" })).toBeVisible();

    // Milestone completion with a note, recorded in the history.
    await openTab(page, "Milestones");
    const booking = page.getByTestId("milestone").filter({ hasText: "Booking confirmed" });
    await booking.getByLabel("Status of Booking confirmed").selectOption("completed");
    await booking.getByLabel("Notes for Booking confirmed").fill("Confirmed with carrier");
    await booking.getByRole("button", { name: "Save Booking confirmed" }).click();
    await expect(booking).toContainText("Completed");
    await expect(booking).toContainText(/completed .* by Esi Admin/);
    // Regression (found on staging): after saving, the row must keep showing the
    // stored values; a second save (e.g. a new note) must not revert the status.
    await expect(booking.getByLabel("Status of Booking confirmed")).toHaveValue("completed");
    await booking.getByLabel("Notes for Booking confirmed").fill("Confirmed with carrier; B/L draft received");
    await booking.getByRole("button", { name: "Save Booking confirmed" }).click();
    await expect(booking.getByRole("status").filter({ hasText: "Milestone updated." })).toBeVisible();
    await page.reload();
    const bookingAfter = page.getByTestId("milestone").filter({ hasText: "Booking confirmed" });
    await expect(bookingAfter.getByLabel("Status of Booking confirmed")).toHaveValue("completed");
    await expect(bookingAfter.getByLabel("Notes for Booking confirmed")).toHaveValue("Confirmed with carrier; B/L draft received");
    // A required milestone offers no "Not applicable" option.
    const release = page.getByTestId("milestone").filter({ hasText: "Customs release obtained" });
    expect(await release.getByLabel("Status of Customs release obtained").locator("option").allTextContents()).not.toContain("Not applicable");

    // Containers: invalid number rejected, valid one added.
    await openTab(page, "Containers");
    await page.getByLabel("Container number").fill("MSCU1234567");
    await page.getByRole("button", { name: "Add container" }).click();
    await expect(page.getByText("Not a valid ISO 6346 container number")).toBeVisible();
    const container = randomContainerNumber();
    await page.getByLabel("Container number").fill(container.toLowerCase());
    await page.getByLabel("Seal number").fill("SEAL-E2E");
    await page.getByLabel("Demurrage free days").fill("7");
    await page.getByRole("button", { name: "Add container" }).click();
    const card = page.getByTestId("container").filter({ hasText: container });
    await expect(card).toBeVisible();

    // Discharged 10 days ago with 7 free days → demurrage overdue.
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 16);
    await card.getByLabel(`Movement for ${container}`, { exact: true }).selectOption("discharged");
    await card.getByLabel(`Time of movement for ${container}`).fill(tenDaysAgo);
    await card.getByLabel(`Location for ${container}`, { exact: true }).fill("Tema");
    await card.getByRole("button", { name: `Record movement for ${container}` }).click();
    await expect(card).toContainText("Discharged from vessel");
    await expect(card).toContainText(/Demurrage: Overdue .*4 days over/);

    await page.goto("/containers?view=alerts");
    await expect(page.getByRole("table", { name: "Containers" })).toContainText(container);
    await page.getByRole("button", { name: /Notifications/ }).click();
    await expect(page.getByRole("list", { name: "Alerts" })).toContainText("past free time");

    // Activity history merges status, milestone and container events.
    await page.goto(`/shipments?q=${encodeURIComponent(commodity.slice(4))}`);
    await page.getByRole("row").filter({ hasText: commodity }).getByRole("link").first().click();
    await openTab(page, "Activity");
    const history = page.getByRole("list", { name: "Activity history" });
    await expect(history).toContainText("Status: Booked → On hold");
    await expect(history).toContainText("Booking confirmed: Completed");
    await expect(history).toContainText(`${container}: Discharged from vessel`);
  });

  test("search and filters find shipments by reference and client", async ({ page }) => {
    await page.goto("/shipments");
    await page.getByLabel("Filter by direction").selectOption("export");
    await expect(page).toHaveURL(/direction=export/);
    await expect(page.getByRole("table", { name: "Shipments" })).toContainText(SEEDED_EXPORT_COMMODITY);
    await expect(page.getByRole("table", { name: "Shipments" })).not.toContainText(SEEDED_IMPORT_COMMODITY);
    await page.getByLabel("Search shipments").fill("CFG-EXP");
    await expect(page).toHaveURL(/q=CFG-EXP/);
    await expect(page.getByRole("table", { name: "Shipments" })).toContainText(/CFG-EXP-\d{4}-\d{5}/);
  });

  test("client detail shows contacts and shipment history; edits are saved", async ({ page, isMobile }) => {
    test.skip(isMobile, "edits shared client data; run once");
    await page.goto("/clients");
    await page.getByRole("link", { name: CLIENT_BETA }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(CLIENT_BETA);
    await page.getByLabel("Contact name").fill("Akosua Beta");
    await page.getByLabel("Contact email").fill("akosua@example.com");
    await page.getByRole("button", { name: "Add contact" }).click();
    await expect(page.getByRole("list", { name: "Contacts" })).toContainText("Akosua Beta");

    await page.getByRole("link", { name: "Edit" }).click();
    await page.getByLabel("Company or individual").selectOption("individual");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Client saved.")).toBeVisible();
    await expect(page.getByText("Client · Individual")).toBeVisible();

    await page.goto("/clients");
    await page.getByRole("link", { name: CLIENT_ALPHA }).click();
    await expect(page.getByRole("list", { name: "Shipment history" })).toContainText(SEEDED_EXPORT_COMMODITY);
  });

  test("vessel schedules: CSV import, change history and validation", async ({ page, isMobile }) => {
    test.skip(isMobile, "imports shared data; run once");
    const vessel = `E2E VESSEL ${Date.now() % 100000}`;
    const eta = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16).replace("T", " ");
    await page.goto("/vessels/import");
    await page.getByLabel("CSV file").setInputFiles({
      name: "schedules.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`vessel_name,voyage_number,port,terminal,eta,shipping_line\n${vessel},101E,Tema,MPS T3,${eta},E2E Line\nBAD ROW,,Tema,,someday,\n`),
    });
    await page.getByRole("button", { name: "Import schedules" }).click();
    await expect(page.getByRole("list", { name: "Rows with errors" })).toContainText("Line 3");
    await expect(formAlert(page)).toContainText("Nothing was imported");

    await page.getByLabel("CSV file").setInputFiles({
      name: "schedules.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`vessel_name,voyage_number,port,terminal,eta,shipping_line\n${vessel},101E,Tema,MPS T3,${eta},E2E Line\n`),
    });
    await page.getByRole("button", { name: "Import schedules" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Imported 1 new" })).toBeVisible();

    await page.goto(`/vessels?when=upcoming&q=${encodeURIComponent(vessel)}`);
    await page.getByRole("link", { name: `${vessel} · 101E` }).click();
    await page.getByLabel("Actual arrival (GMT)").fill(new Date().toISOString().slice(0, 16));
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Schedule saved.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Change history" })).toContainText("Actual arrival");
    await expect(page.getByText("Source: Manual entry")).toBeVisible();

    await page.goto("/vessels/new");
    await page.getByLabel("Vessel name").fill("BAD IMO SHIP");
    await page.getByLabel("IMO number").fill("1234568");
    await page.getByLabel("Voyage").fill("1");
    await page.getByRole("button", { name: "Add schedule" }).click();
    await expect(page.getByText("Not a valid IMO number")).toBeVisible();
    await page.goto("/vessels/import");
    await expect(page.getByRole("list", { name: "Schedule sources" })).toContainText("MPS Ghana (Tema)");
    await expect(page.getByRole("list", { name: "Schedule sources" }).getByText("Not configured")).toHaveCount(2);
  });

  test("tasks: assignment, overdue alert and completion by the assignee", async ({ page, browser, isMobile }) => {
    test.skip(isMobile, "creates shared tasks; run once");
    const title = `E2E Collect delivery order ${Date.now()}`;
    await page.goto("/tasks?view=open");
    await page.getByRole("textbox", { name: /^Task/ }).fill(title);
    await page.getByLabel("Assign to").selectOption({ label: USERS.ops.fullName });
    await page.getByLabel("Priority").selectOption("urgent");
    await page.getByLabel("Deadline (GMT)").fill(new Date(Date.now() - 3_600_000).toISOString().slice(0, 16));
    await page.getByRole("button", { name: "Create task" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Task created." })).toBeVisible();

    const ops = await browser.newContext({ storageState: storageStatePath("ops") });
    const opsPage = await ops.newPage();
    await opsPage.goto("/tasks?view=mine");
    const row = opsPage.getByRole("row").filter({ hasText: title });
    await expect(row).toContainText("Overdue");
    await opsPage.goto("/dashboard");
    await expect(opsPage.getByRole("button", { name: /Notifications \(\d+\)/ })).toBeVisible();
    await opsPage.goto("/tasks?view=mine");
    // Regression (found on staging): the select must keep showing the saved status.
    const statusSelect = opsPage.getByRole("row").filter({ hasText: title }).getByLabel(`Status of ${title}`);
    await statusSelect.selectOption("in_progress");
    await opsPage.waitForLoadState("networkidle");
    await expect(statusSelect).toHaveValue("in_progress");
    await opsPage.reload();
    await expect(statusSelect).toHaveValue("in_progress");
    await statusSelect.selectOption("done");
    await expect(opsPage.getByRole("row").filter({ hasText: title })).toHaveCount(0);
    await ops.close();
  });

  test("dashboard shows live counts", async ({ page }) => {
    await page.goto("/dashboard");
    for (const title of ["Active import shipments", "Active export shipments", "Completed shipments", "Containers in transit", "Upcoming vessel arrivals", "Delayed shipments", "Overdue tasks"]) {
      await expect(page.locator('[data-kpi="live"]').filter({ hasText: title }), title).toBeVisible();
    }
    // Since Phase 4 the finance cards show recorded figures too (finance roles only).
    await expect(page.locator('[data-kpi="live"]').filter({ hasText: "Outstanding receivables" })).toBeVisible();
  });

  test("milestone workflow templates can be customised by managers", async ({ page, isMobile }) => {
    test.skip(isMobile, "changes templates; run once");
    await page.goto("/admin/workflows");
    const name = `E2E Fumigation ${Date.now() % 100000}`;
    await page.getByLabel("New import milestone").fill(name);
    // Added inactive so it does not change the milestones of other tests' new shipments.
    await page.getByLabel("Active: new milestone").first().uncheck();
    await page.getByRole("button", { name: "Add", exact: true }).first().click();
    await expect(page.getByRole("list", { name: "import milestone templates" }).locator(`input[name="name"][value="${name}"]`)).toHaveCount(1);
  });
});

test.describe("finance isolation", () => {
  test.describe("operations staff", () => {
    test.use({ storageState: storageStatePath("ops") });
    test("never sees credit terms and cannot manage workflows", async ({ page }) => {
      await page.goto("/clients");
      await page.getByRole("link", { name: CLIENT_ALPHA }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(CLIENT_ALPHA);
      await expect(page.getByTestId("credit-terms")).toHaveCount(0);
      await expect(page.getByText("Credit terms")).toHaveCount(0);
      await page.goto("/admin/workflows");
      await expect(page.getByText("You do not have permission to view this page")).toBeVisible();
    });
  });

  test.describe("accountant", () => {
    test.use({ storageState: storageStatePath("accountant") });
    test("can set and see credit terms", async ({ page, isMobile }) => {
      test.skip(isMobile, "edits shared data; run once");
      await page.goto("/clients");
      await page.getByRole("link", { name: CLIENT_ALPHA }).click();
      const section = page.getByTestId("credit-terms");
      await expect(section).toBeVisible();
      await section.getByLabel("Payment terms (days)").fill("45");
      await section.getByLabel("Credit limit").fill("75000");
      await section.getByRole("button", { name: "Save credit terms" }).click();
      await expect(section).toContainText("45 days");
      await expect(section).toContainText("GHS 75,000.00");
    });
  });
});

test.describe("client portal", () => {
  test.use({ storageState: storageStatePath("client") });
  test("lists the client's own shipments without internal details", async ({ page }) => {
    await page.goto("/portal");
    const list = page.getByRole("list", { name: "Your shipments" });
    await expect(list).toContainText(SEEDED_EXPORT_COMMODITY);
    await expect(list).toContainText(SEEDED_IMPORT_COMMODITY);
    await expect(list).toContainText(/CFG-(IMP|EXP)-\d{4}-\d{5}/);
    await expect(page.getByText("Internal notes")).toHaveCount(0);
    await page.goto("/shipments");
    await expect(page).toHaveURL(/\/portal$/);
  });
});
