import { expect, test, type APIRequestContext } from "@playwright/test";

import { E2E_PASSWORD, MAILPIT_URL, USERS, formAlert, login } from "./support";

test.describe("signed out", () => {
  test("protected pages redirect to /login with a safe next parameter", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await page.goto("/clients/new");
    await expect(page).toHaveURL(/\/login\?next=%2Fclients%2Fnew$/);
    await page.goto("/portal");
    await expect(page).toHaveURL(/\/login\?next=%2Fportal$/);
  });

  test("sign-in and sign-up pages show the designer credit", async ({ page }) => {
    for (const path of ["/login", "/signup"]) {
      await page.goto(path);
      await expect(page.getByText("Designed and built by Mr. Ami")).toBeVisible();
    }
  });

  test("the eye button shows and hides the password", async ({ page }) => {
    await page.goto("/login");
    const password = page.getByLabel(/^Password/);
    await password.fill("Secret-pass-1");
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue("Secret-pass-1");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("bad credentials show one generic error (no account enumeration)", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(USERS.ops.email);
    await page.getByLabel(/^Password/).fill("Wrong-password-1");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(formAlert(page)).toHaveText("Invalid email or password.");

    await page.getByLabel("Email").fill(`nobody@${USERS.ops.email.split("@")[1]}`);
    await page.getByLabel(/^Password/).fill("Wrong-password-1");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(formAlert(page)).toHaveText("Invalid email or password.");
    await expect(page).toHaveURL(/\/login/);
  });

  test("sign-in returns to the requested page and ignores external next values", async ({ page }) => {
    await page.goto("/clients");
    await expect(page).toHaveURL(/\/login\?next=%2Fclients$/);
    await page.getByLabel("Email").fill(USERS.ops.email);
    await page.getByLabel(/^Password/).fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/clients$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Clients");
  });

  test("an open-redirect next parameter falls back to the dashboard", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, USERS.ops, E2E_PASSWORD, "/login?next=%2F%2Fevil.example.com");
    await expect(page).toHaveURL(/localhost:3100\/dashboard$/);
    await context.close();
  });
});

test.describe("session", () => {
  test("staff can sign out from the user menu", async ({ page, isMobile }) => {
    test.skip(isMobile, "sign-out revokes the user's sessions; run once to avoid cross-project interference");
    await login(page, USERS.logout);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.locator("#user-menu-trigger").click();
    await expect(page.getByRole("menu")).toContainText("Operations Staff");
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });
});

type MailpitSummary = { ID: string; Created: string; To: { Address: string }[] };

async function latestEmailTo(request: APIRequestContext, address: string, since: number): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const res = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${address}"` } });
    if (res.ok()) {
      const body = (await res.json()) as { messages: MailpitSummary[] };
      const fresh = body.messages.find((m) => Date.parse(m.Created) >= since - 2_000);
      if (fresh) {
        const msg = await request.get(`${MAILPIT_URL}/api/v1/message/${fresh.ID}`);
        const detail = (await msg.json()) as { HTML: string; Text: string };
        return `${detail.Text}\n${detail.HTML}`;
      }
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  throw new Error(`No email for ${address} arrived in Mailpit`);
}

test.describe("password recovery", () => {
  test("forgot password → email link → set new password → sign in", async ({ page, request, isMobile }) => {
    test.skip(isMobile, "changes the user's password; run once");
    const newPassword = `Harbour-New-${Date.now() % 100000}`;

    await page.goto("/forgot-password");
    const since = Date.now();
    await page.getByLabel("Email").fill(USERS.reset.email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("If an account exists for that email");

    const email = await latestEmailTo(request, USERS.reset.email, since);
    const link = email.match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]*/)?.[0]?.replaceAll("&amp;", "&");
    expect(link, "recovery link in email").toBeTruthy();

    await page.goto(link!);
    await expect(page).toHaveURL(/\/reset-password$/);
    await page.getByLabel(/^New password/).fill(newPassword);
    await page.getByLabel(/^Confirm new password/).fill(newPassword);
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // The new password works and the old one no longer does.
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email").fill(USERS.reset.email);
    await page.getByLabel(/^Password/).fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(formAlert(page)).toHaveText("Invalid email or password.");
    await login(page, USERS.reset, newPassword);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("an invalid recovery code is rejected", async ({ page }) => {
    await page.goto("/auth/callback?code=not-a-real-code&next=%2Freset-password");
    await expect(page).toHaveURL(/\/login\?error=link_invalid$/);
    await expect(formAlert(page)).toContainText("invalid or has expired");
  });
});

test.describe("profile", () => {
  test("staff can update their name and phone", async ({ page, isMobile }) => {
    test.skip(isMobile, "mutates a shared profile; run once");
    await login(page, USERS.profile);
    await page.goto("/profile");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My profile");
    await page.getByLabel("Full name").fill("Ato Profile Updated");
    await page.getByLabel("Phone").fill("+233 24 000 0000");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Profile updated." })).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Full name")).toHaveValue("Ato Profile Updated");
    await expect(page.locator("#user-menu-trigger")).toContainText("Ato Profile Updated");
  });

  test("invalid profile input is rejected inline", async ({ page, isMobile }) => {
    test.skip(isMobile, "uses the shared profile user; run once");
    await login(page, USERS.profile);
    await page.goto("/profile");
    await page.getByLabel("Phone").fill("not a phone");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Enter a valid phone number")).toBeVisible();
  });
});
