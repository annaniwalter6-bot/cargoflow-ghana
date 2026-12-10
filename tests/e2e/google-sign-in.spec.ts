import { expect, test, type Page } from "@playwright/test";

import { formAlert } from "./support";

/**
 * "Continue with Google" (AUTH_GOOGLE_ENABLED=true in CI). Google itself is
 * never contacted: the request to Supabase's /authorize endpoint is
 * intercepted and checked (provider, PKCE challenge, safe return address).
 */

async function startGoogle(page: Page, button: string): Promise<URL> {
  const authorize = page.waitForRequest((r) => r.url().includes("/auth/v1/authorize"));
  await page.route("**/auth/v1/authorize**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>Google</p>" }));
  await page.getByRole("button", { name: button }).click();
  return new URL((await authorize).url());
}

test.describe("Google sign-in", () => {
  test("sign-in page sends the user to Google with PKCE and a safe return path", async ({ page }) => {
    await page.goto("/login?next=%2Fshipments");
    await expect(page.getByText("or with email")).toBeVisible();
    const url = await startGoogle(page, "Continue with Google");
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("code_challenge")).toBeTruthy();
    expect(url.searchParams.get("code_challenge_method")?.toLowerCase()).toBe("s256");
    const back = new URL(url.searchParams.get("redirect_to")!);
    expect(back.pathname).toBe("/auth/callback");
    expect(back.searchParams.get("next")).toBe("/shipments");
  });

  test("an unsafe next path is replaced before leaving for Google", async ({ page }) => {
    await page.goto("/login?next=https%3A%2F%2Fevil.example");
    const url = await startGoogle(page, "Continue with Google");
    expect(new URL(url.searchParams.get("redirect_to")!).searchParams.get("next")).toBe("/dashboard");
  });

  test("sign-up with Google continues to company setup, or back to an invitation", async ({ page }) => {
    await page.goto("/signup");
    let url = await startGoogle(page, "Sign up with Google");
    expect(new URL(url.searchParams.get("redirect_to")!).searchParams.get("next")).toBe("/onboarding");

    await page.goto("/signup?next=%2Finvite%2Fsome-token");
    url = await startGoogle(page, "Sign up with Google");
    expect(new URL(url.searchParams.get("redirect_to")!).searchParams.get("next")).toBe("/invite/some-token");
  });

  test("cancelling at Google returns to sign-in with a clear message", async ({ page }) => {
    await page.goto("/auth/callback?error=access_denied&error_description=User%20cancelled");
    await expect(page).toHaveURL(/\/login\?error=oauth_failed$/);
    await expect(formAlert(page)).toContainText("Google sign-in did not complete");
  });
});

test("the Google button shows Google's G logo", async ({ page }) => {
  await page.goto("/login");
  const logo = page.getByRole("button", { name: "Continue with Google" }).locator('img[src="/brand/google-g.svg"]');
  await expect(logo).toBeVisible();
  const res = await page.request.get("/brand/google-g.svg");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/svg+xml");
});
