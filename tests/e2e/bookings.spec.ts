import { expect, test, type Browser, type Page } from "@playwright/test";

import { signedIn } from "./finance-helpers";
import { CLIENT_ALPHA, USERS, formAlert, storageStatePath } from "./support";

/**
 * Phase 5 — client booking requests and the case file. The portal user
 * (CLIENT_ALPHA) requests a booking; staff pick it up and accept it (which
 * opens the shipment case) or decline it; the client follows the outcome.
 */

const REF_EXPORT = /^CFG-EXP-\d{4}-\d{5}$/;

async function as(browser: Browser, user: "client" | "exp" | "admin" | "ops" | "imp"): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(user) });
  return context.newPage();
}

/** Submits a request through the portal form and returns its BR number. */
async function requestViaPortal(page: Page, commodity: string, opts: { direction?: "Export" | "Import"; containers?: string } = {}) {
  await page.goto("/portal/bookings/new");
  await page.getByRole("radio", { name: new RegExp(`^${opts.direction ?? "Export"}`) }).check({ force: true });
  await page.getByRole("radio", { name: /^Full container/ }).check({ force: true });
  await page.getByLabel(/^Goods\*?$/).fill(commodity);
  await page.getByLabel(/^Number of containers\*?$/).fill(opts.containers ?? "2");
  await page.getByLabel("Container size").selectOption("40ft_hc");
  await page.getByLabel(/^From \(port of loading\)\*?$/).fill("Tema");
  await page.getByLabel(/^To \(port of discharge\)\*?$/).fill("Rotterdam");
  await page.getByRole("button", { name: "Send booking request" }).click();
  await expect(page).toHaveURL(/\/portal\/bookings\?sent=BR-\d{4}-\d{5}$/);
  return decodeURIComponent(page.url().split("sent=")[1]!);
}

/** Creates a request through the portal API (same database function as the form). */
async function apiRequest(commodity: string, direction: "export" | "import" = "export"): Promise<{ id: string; number: string }> {
  const db = await signedIn(USERS.client);
  const client = await db.from("clients").select("id").eq("name", CLIENT_ALPHA).single();
  if (client.error) throw new Error(`client: ${client.error.message}`);
  const { data, error } = await db.rpc("portal_submit_booking_request", {
    p_client_id: client.data.id,
    p_direction: direction,
    p_load_type: "fcl",
    p_commodity: commodity,
    p_port_of_loading: direction === "export" ? "Tema" : "Shanghai",
    p_port_of_discharge: direction === "export" ? "Antwerp" : "Tema",
    p_submission_id: crypto.randomUUID(),
    p_container_count: 1,
    p_container_size: "20ft",
  });
  if (error || !data?.[0]) throw new Error(`portal_submit_booking_request: ${error?.message}`);
  return { id: data[0].id as string, number: data[0].request_number as string };
}

test.describe("booking request → case", () => {
  test("client requests, export officer picks up and accepts, the case opens and the client sees it confirmed", async ({ browser, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    test.setTimeout(120_000);
    const commodity = `E2E Shea butter ${Date.now()}`;

    // 1. Client requests a booking in the portal.
    const client = await as(browser, "client");
    const number = await requestViaPortal(client, commodity);
    const mine = client.getByTestId("portal-booking-request").filter({ hasText: number });
    await expect(mine).toContainText("Received");
    await expect(mine).toContainText("2 × 40 ft high cube");
    await expect(mine).toContainText("Tema → Rotterdam");

    // 2. Staff see it in the inbox (and in the sidebar badge) and pick it up.
    const staff = await as(browser, "exp");
    await staff.goto("/bookings");
    await expect(staff.getByRole("heading", { level: 1 })).toHaveText("Booking requests");
    await expect(staff.getByTestId("nav-badge-bookings")).toBeVisible();
    const row = staff.getByRole("row").filter({ hasText: number });
    await expect(row).toContainText(commodity);
    await row.getByRole("link", { name: number }).click();
    await expect(staff.getByTestId("request-status")).toHaveText("New");
    await staff.getByRole("button", { name: "Pick up" }).click();
    await expect(staff.getByTestId("request-status")).toHaveText("In review");
    await expect(staff.getByText("You picked up this request")).toBeVisible();

    // 3. Accept: records the shipping line booking number and opens the case.
    const bookingNo = `MAEU${Date.now().toString().slice(-8)}`;
    await staff.getByLabel("Shipping line booking no.").fill(bookingNo);
    await staff.getByRole("button", { name: "Accept & open case" }).last().click();
    await expect(staff).toHaveURL(/\/shipments\/[0-9a-f-]{36}\?opened=1$/);
    await expect(staff.getByRole("heading", { level: 1 })).toHaveText(REF_EXPORT);
    const reference = (await staff.getByRole("heading", { level: 1 }).textContent())!.trim();
    await expect(staff.getByTestId("shipment-status")).toHaveText("Booked");
    await expect(staff.getByText("Case opened. The client now sees this booking as confirmed.")).toBeVisible();
    await expect(staff.getByRole("region", { name: "Case progress" })).toContainText(/0\/\d+ milestones/);
    await expect(staff.getByTestId("case-origin")).toContainText(number);
    await expect(staff.getByText(bookingNo)).toBeVisible();

    // 4. Stakeholders are recorded on the case.
    await staff.getByLabel("Role", { exact: true }).selectOption("haulier");
    await staff.getByLabel(/^Name \/ company\*?$/).fill("E2E Kofi Haulage");
    await staff.getByLabel("Phone", { exact: true }).fill("+233 20 000 0000");
    await staff.getByRole("button", { name: "Add stakeholder" }).click();
    await expect(staff.getByTestId("party").filter({ hasText: "E2E Kofi Haulage" })).toContainText("Haulier");

    // 5. The activity tab tells the whole story.
    await staff.getByRole("navigation", { name: "Case sections" }).getByRole("link", { name: /^Activity/ }).click();
    const history = staff.getByRole("list", { name: "Activity history" });
    await expect(history).toContainText(`Booking requested by the client (${number})`);
    await expect(history).toContainText("Request accepted — case opened");
    await expect(history).toContainText("Stakeholder added: E2E Kofi Haulage");

    // 6. The client sees it confirmed with the shipment reference, and the shipment itself.
    await client.goto("/portal/bookings");
    await expect(mine).toContainText("Confirmed");
    await expect(mine).toContainText(reference);
    await expect(mine.getByRole("button", { name: "Cancel request" })).toHaveCount(0);
    await client.goto("/portal");
    await expect(client.getByTestId("portal-shipment").filter({ hasText: reference })).toContainText(commodity);
    // Staff-only details never reach the portal.
    await expect(client.getByText("E2E Kofi Haulage")).toHaveCount(0);
  });

  test("staff decline with a reason the client can read; the client can cancel an open request", async ({ browser, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const declined = await apiRequest(`E2E Cashew decline ${Date.now()}`);
    const cancelled = await apiRequest(`E2E Cashew cancel ${Date.now()}`);

    const admin = await as(browser, "admin");
    await admin.goto(`/bookings/${declined.id}`);
    await admin.getByRole("radio", { name: "Decline" }).click();
    await admin.getByRole("button", { name: "Decline request" }).click();
    await expect(admin.getByText("Tell the client why")).toBeVisible();
    await admin.getByLabel(/^Reason \(the client will see this\)\*?$/).fill("E2E No vessel space before your date");
    await admin.getByRole("button", { name: "Decline request" }).click();
    await expect(admin.getByTestId("request-status")).toHaveText("Declined");

    const client = await as(browser, "client");
    await client.goto("/portal/bookings");
    const d = client.getByTestId("portal-booking-request").filter({ hasText: declined.number });
    await expect(d).toContainText("Declined");
    await expect(d).toContainText("E2E No vessel space before your date");

    const c = client.getByTestId("portal-booking-request").filter({ hasText: cancelled.number });
    await c.getByRole("button", { name: "Cancel request" }).click();
    await expect(client.getByText("Request cancelled.")).toBeVisible();
    await expect(c).toContainText("Cancelled");

    await admin.goto("/bookings?view=done");
    await expect(admin.getByRole("row").filter({ hasText: cancelled.number })).toContainText("Cancelled by client");
    await expect(admin.getByRole("row").filter({ hasText: declined.number })).toContainText("Declined");
  });

  test("the portal form checks required fields", async ({ browser, isMobile }) => {
    test.skip(isMobile, "desktop only");
    const client = await as(browser, "client");
    await client.goto("/portal/bookings/new");
    await client.getByLabel(/^Number of containers\*?$/).fill("");
    await client.getByRole("button", { name: "Send booking request" }).click();
    await expect(formAlert(client).filter({ hasText: "Please check the highlighted fields." })).toBeVisible();
    await expect(client.getByText("Describe the goods")).toBeVisible();
    await expect(client.getByText("How many containers do you need?")).toBeVisible();
  });
});

test.describe("booking access", () => {
  test("clients cannot open the staff inbox; operations staff can view but not decide", async ({ browser, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const request = await apiRequest(`E2E Access check ${Date.now()}`);

    const client = await as(browser, "client");
    await client.goto("/bookings");
    await expect(client).toHaveURL(/\/portal$/);

    const ops = await as(browser, "ops");
    await ops.goto(`/bookings/${request.id}`);
    await expect(ops.getByRole("heading", { level: 1 })).toHaveText(request.number);
    await expect(ops.getByText("Only staff who manage export shipments can accept or decline this request.")).toBeVisible();
    await expect(ops.getByRole("button", { name: "Pick up" })).toHaveCount(0);

    const imp = await as(browser, "imp");
    await imp.goto(`/bookings/${request.id}`);
    await expect(imp.getByRole("button", { name: /Accept & open case/ })).toHaveCount(0);

    const accountant = await signedIn(USERS.accountant);
    const pick = await accountant.rpc("pick_up_booking_request", { p_request_id: request.id });
    expect(pick.error?.code).toBe("42501");
  });

  test("the inbox and portal pages render on mobile", async ({ browser }) => {
    const ops = await as(browser, "ops");
    await ops.goto("/bookings");
    await expect(ops.getByRole("heading", { level: 1 })).toHaveText("Booking requests");
    const client = await as(browser, "client");
    await client.goto("/portal/bookings");
    await expect(client.getByRole("heading", { level: 1 })).toHaveText("Bookings");
    await client.getByRole("link", { name: "Request a booking" }).first().click();
    await expect(client.getByRole("heading", { level: 1 })).toHaveText("Request a booking");
  });
});
