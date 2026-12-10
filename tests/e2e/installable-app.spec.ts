import { expect, test } from "@playwright/test";

import { storageStatePath } from "./support";

/** Installable app: manifest, icons, service worker and offline page load without signing in; install help is shown. */
test.describe("installable app (signed out)", () => {
  test("manifest describes an installable app", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const m = await res.json();
    expect(m.name).toBe("CargoFlow Ghana");
    expect(m.short_name).toBe("CargoFlow");
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/");
    const sizes = (m.icons as { sizes: string; purpose: string }[]).map((i) => `${i.sizes}:${i.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
    for (const icon of m.icons as { src: string }[]) expect((await request.get(icon.src)).status(), icon.src).toBe(200);
  });

  test("service worker and offline page are public, and pages link the manifest", async ({ page, request }) => {
    const sw = await request.get("/sw.js");
    expect(sw.status()).toBe(200);
    expect(sw.headers()["content-type"]).toContain("javascript");
    expect(await sw.text()).toContain("offline.html");
    const offline = await request.get("/offline.html");
    expect(offline.status()).toBe(200);
    expect(await offline.text()).toContain("You're offline");
    expect((await request.get("/icons/apple-touch-icon.png")).status()).toBe(200);

    await page.goto("/login");
    const manifest = page.locator('link[rel="manifest"]');
    await expect(manifest).toHaveAttribute("href", "/manifest.webmanifest");
    // Cookies go with the manifest request, so a login-protected deployment can still be installed.
    await expect(manifest).toHaveAttribute("crossorigin", "use-credentials");
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon\.png/);
  });
});

test.describe("installable app (staff)", () => {
  test.use({ storageState: storageStatePath("ops") });

  test("profile explains how to install, and the user menu links to it", async ({ page, isMobile }) => {
    await page.goto("/profile");
    const panel = page.getByTestId("install-app");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("list", { name: "How to install" })).toContainText(isMobile ? "Install app" : "Install CargoFlow Ghana");
  });

  test("the browser's install offer is kept when it arrives before the profile page opens", async ({ page }) => {
    await page.goto("/dashboard");
    // Chrome fires its one-time install offer on whatever page loads first: here, the dashboard.
    await page.evaluate(() => {
      const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => {
          (window as Window & { __cfPrompted?: boolean }).__cfPrompted = true;
        },
        userChoice: Promise.resolve({ outcome: "accepted" as const }),
      });
      window.dispatchEvent(offer);
    });
    // Then the user opens the install section from the user menu (in-app navigation, no reload).
    await page.locator("#user-menu-trigger").click();
    await page.getByRole("menuitem", { name: "Install the app" }).click();
    await expect(page).toHaveURL(/\/profile#install$/);
    const panel = page.getByTestId("install-app");
    await panel.getByRole("button", { name: "Install CargoFlow" }).click();
    await expect(panel).toContainText("CargoFlow is installed");
    expect(await page.evaluate(() => (window as Window & { __cfPrompted?: boolean }).__cfPrompted)).toBe(true);
  });
});

test.describe("installable app (client portal)", () => {
  test.use({ storageState: storageStatePath("client") });

  test("portal footer offers the same install help", async ({ page }) => {
    await page.goto("/portal");
    await page.getByText("Install the CargoFlow app on this device").click();
    await expect(page.getByTestId("install-app")).toBeVisible();
  });
});
