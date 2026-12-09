import { expect, test, type Browser, type Page } from "@playwright/test";

import { CLIENT_ALPHA, E2E_COMPANY_PREFIX, E2E_EMAIL_DOMAIN, E2E_PASSWORD, USERS, formAlert, login, storageStatePath } from "./support";

/**
 * Phase 6 — self-service companies. A freight forwarder signs up and creates
 * a company (pending), the platform administrator approves it, the new admin
 * invites a staff member by link, and an existing company gives a client
 * contact portal access by link. Local Auth auto-confirms emails.
 */

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

async function fillSignup(page: Page, fullName: string, email?: string) {
  await page.getByLabel(/^Your full name\*?$/).fill(fullName);
  if (email) await page.getByLabel(/^Work email\*?$/).fill(email);
  await page.getByLabel(/^Password\*?$/).fill(E2E_PASSWORD);
  await page.getByLabel(/^Confirm password\*?$/).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function freshPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

test.describe("self-service companies", () => {
  test("sign up, approval, staff invitation", async ({ browser, isMobile }) => {
    test.skip(isMobile, "creates accounts; run once");
    test.setTimeout(120_000);
    const id = stamp();
    const company = `${E2E_COMPANY_PREFIX}Self Service ${id}`;
    const founderEmail = `founder-${id}@${E2E_EMAIL_DOMAIN}`;
    const hireEmail = `hire-${id}@${E2E_EMAIL_DOMAIN}`;

    // 1. Sign up and create the company.
    const founder = await freshPage(browser);
    await founder.goto("/login");
    await founder.getByRole("link", { name: "Create a company account" }).click();
    await expect(founder).toHaveURL(/\/signup$/);
    await fillSignup(founder, "Adjoa Founder", founderEmail);
    await expect(founder).toHaveURL(/\/onboarding$/);
    await founder.getByLabel(/^Company name\*?$/).fill(company);
    await founder.getByLabel(/^Phone$/).fill("+233 24 555 0100");
    await founder.getByRole("button", { name: "Submit for approval" }).click();
    await expect(founder).toHaveURL(/\/no-access$/);
    await expect(founder.getByRole("heading", { name: "Awaiting approval" })).toBeVisible();
    await expect(founder.getByText(company)).toBeVisible();

    // A pending company cannot reach the app.
    await founder.goto("/dashboard");
    await expect(founder).toHaveURL(/\/no-access$/);

    // 2. The platform administrator approves it.
    const owner = await freshPage(browser);
    await login(owner, USERS.platform);
    await owner.goto("/platform");
    const row = owner.getByRole("row").filter({ hasText: company });
    await expect(row).toContainText("Awaiting approval");
    await expect(row).toContainText(founderEmail);
    await row.getByRole("button", { name: `Approve ${company}` }).click();
    await expect(row).toContainText("Active");

    // 3. The founder is now the administrator of a working company.
    await founder.goto("/dashboard");
    await expect(founder).toHaveURL(/\/dashboard$/);
    await founder.goto("/admin");
    await expect(founder.getByRole("table", { name: "Team members" })).toContainText("Adjoa Founder");

    // 4. Invite a staff member by link.
    await founder.getByLabel(/^Email\*?$/).fill(hireEmail);
    await founder.getByLabel(/^Role\*?$/).selectOption("documentation_officer");
    await founder.getByRole("button", { name: "Create invitation link" }).click();
    const linkBox = founder.getByRole("textbox", { name: "Invitation link" });
    await expect(linkBox).toHaveValue(/\/invite\/[0-9a-f]{64}$/);
    const link = await linkBox.inputValue();
    await founder.reload();
    await expect(founder.getByRole("list", { name: "Pending invitations" })).toContainText(hireEmail);

    // 5. The invitee opens the link, creates an account and joins.
    const hire = await freshPage(browser);
    await hire.goto(new URL(link).pathname);
    await expect(hire.getByRole("heading", { name: "You are invited" })).toBeVisible();
    await expect(hire.getByText(`${company} as Documentation Officer`)).toBeVisible();
    await hire.getByRole("link", { name: "Create my account" }).click();
    await expect(hire.getByLabel(/^Work email\*?$/)).toHaveValue(hireEmail);
    await fillSignup(hire, "Kofi Hire");
    await expect(hire).toHaveURL(/\/invite\/[0-9a-f]{64}$/);
    await hire.getByRole("button", { name: "Accept invitation" }).click();
    await expect(hire).toHaveURL(/\/dashboard$/);

    // The link cannot be used again.
    const again = await freshPage(browser);
    await again.goto(new URL(link).pathname);
    await expect(formAlert(again)).toContainText("already been used");

    await founder.goto("/admin");
    await expect(founder.getByRole("table", { name: "Team members" })).toContainText("Kofi Hire");
    await expect(founder.getByRole("list", { name: "Pending invitations" })).toHaveCount(0);

    // The administrator can change the new member's role.
    await founder.getByLabel("Role of Kofi Hire").selectOption("export_officer");
    await founder.getByRole("button", { name: "Save role" }).click();
    await expect(founder.getByRole("button", { name: "Save role" })).toHaveCount(0);
    await founder.reload();
    await expect(founder.getByLabel("Role of Kofi Hire")).toHaveValue("export_officer");

    // 6. Suspending the company closes it for everyone.
    await owner.reload();
    await row.getByRole("button", { name: `Suspend ${company}` }).click();
    await row.getByLabel("Reason for suspending").fill("E2E check");
    await row.getByRole("button", { name: "Confirm suspend" }).click();
    await expect(row).toContainText("Suspended");
    await hire.goto("/dashboard");
    await expect(hire).toHaveURL(/\/no-access$/);
    await expect(hire.getByRole("heading", { name: "Workspace suspended" })).toBeVisible();
  });

  test("client portal access by invitation link", async ({ browser, isMobile }) => {
    test.skip(isMobile, "creates accounts; run once");
    test.setTimeout(90_000);
    const contactEmail = `buyer-${stamp()}@${E2E_EMAIL_DOMAIN}`;

    const admin = await (await browser.newContext({ storageState: storageStatePath("admin") })).newPage();
    await admin.goto("/clients");
    await admin.getByRole("link", { name: CLIENT_ALPHA }).first().click();
    const portal = admin.getByTestId("portal-access");
    await portal.getByLabel(/^Email for portal access\*?$/).fill(contactEmail);
    await portal.getByRole("button", { name: "Invite to portal" }).click();
    const link = await portal.getByRole("textbox", { name: "Invitation link" }).inputValue();
    expect(link).toMatch(/\/invite\/[0-9a-f]{64}$/);

    const buyer = await freshPage(browser);
    await buyer.goto(new URL(link).pathname);
    await expect(buyer.getByText(`for ${CLIENT_ALPHA}`)).toBeVisible();
    await buyer.getByRole("link", { name: "Create my account" }).click();
    await fillSignup(buyer, "Akosua Buyer");
    await buyer.getByRole("button", { name: "Accept invitation" }).click();
    await expect(buyer).toHaveURL(/\/portal$/);

    await admin.reload();
    await expect(admin.getByRole("list", { name: "Portal accounts" })).toContainText(contactEmail);
  });

  test("an invitation for someone else cannot be accepted", async ({ browser, isMobile }) => {
    test.skip(isMobile, "creates data; run once");
    const admin = await (await browser.newContext({ storageState: storageStatePath("admin") })).newPage();
    await admin.goto("/admin");
    await admin.getByLabel(/^Email\*?$/).fill(`someone-${stamp()}@${E2E_EMAIL_DOMAIN}`);
    await admin.getByLabel(/^Role\*?$/).selectOption("operations_staff");
    await admin.getByRole("button", { name: "Create invitation link" }).click();
    const link = await admin.getByRole("textbox", { name: "Invitation link" }).inputValue();

    // A signed-in member of another company is told to sign out first.
    const ops = await (await browser.newContext({ storageState: storageStatePath("ops") })).newPage();
    await ops.goto(new URL(link).pathname);
    await expect(formAlert(ops)).toContainText("already belongs to a company");
    await expect(ops.getByRole("button", { name: "Accept invitation" })).toHaveCount(0);
  });

  test("the platform console is hidden from company administrators", async ({ browser }) => {
    const admin = await (await browser.newContext({ storageState: storageStatePath("admin") })).newPage();
    const res = await admin.goto("/platform");
    expect(res?.status()).toBe(404);
  });
});
