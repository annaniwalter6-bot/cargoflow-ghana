import { existsSync } from "node:fs";
import { join } from "node:path";

import { expect, type Locator, type Page } from "@playwright/test";

/** All E2E data lives in companies prefixed with this and users on this domain. */
export const E2E_COMPANY_PREFIX = "E2E ";
export const E2E_EMAIL_DOMAIN = "e2e.cargoflow.test";
export const E2E_PASSWORD = "Harbour-E2e-2026";

export const COMPANY_A = `${E2E_COMPANY_PREFIX}Freight Ghana Ltd`;
export const COMPANY_B = `${E2E_COMPANY_PREFIX}Other Tenant Ltd`;
export const CLIENT_ALPHA = "E2E Client Alpha";
export const CLIENT_BETA = "E2E Client Beta";
export const CLIENT_OTHER_TENANT = "E2E Other Tenant Client";

export type SeedUser = {
  key: string;
  email: string;
  fullName: string;
  /** Staff role key, or "client" for a portal user linked to CLIENT_ALPHA. */
  role: string;
  company: "A" | "B";
};

const email = (local: string) => `${local}@${E2E_EMAIL_DOMAIN}`;

export const USERS = {
  admin: { key: "admin", email: email("admin"), fullName: "Esi Admin", role: "super_admin", company: "A" },
  accountant: { key: "accountant", email: email("accountant"), fullName: "Kwame Accounts", role: "accountant", company: "A" },
  ops: { key: "ops", email: email("ops"), fullName: "Yaw Operations", role: "operations_staff", company: "A" },
  client: { key: "client", email: email("client"), fullName: "Abena Client", role: "client", company: "A" },
  // Users whose sessions or credentials are changed by tests get their own accounts.
  logout: { key: "logout", email: email("logout"), fullName: "Kofi Logout", role: "operations_staff", company: "A" },
  reset: { key: "reset", email: email("reset"), fullName: "Efua Reset", role: "operations_staff", company: "A" },
  profile: { key: "profile", email: email("profile"), fullName: "Ato Profile", role: "operations_staff", company: "A" },
  otherAdmin: { key: "otherAdmin", email: email("other-admin"), fullName: "Other Admin", role: "super_admin", company: "B" },
  /** CargoFlow platform administrator (also a member of company B, like the owner of their own company). */
  platform: { key: "platform", email: email("platform"), fullName: "Nana Platform", role: "operations_staff", company: "B" },
  imp: { key: "imp", email: email("import-officer"), fullName: "Ama Imports", role: "import_officer", company: "A" },
  exp: { key: "exp", email: email("export-officer"), fullName: "Kojo Exports", role: "export_officer", company: "A" },
} as const satisfies Record<string, SeedUser>;

export type UserKey = keyof typeof USERS;

/** Roles whose signed-in browser state is prepared once by the setup project. */
export const STORED_SESSIONS = ["admin", "accountant", "ops", "client", "imp", "exp"] as const satisfies readonly UserKey[];

/** Seeded shipments (created by the setup project). */
export const SEEDED_EXPORT_COMMODITY = "E2E Cocoa beans (seeded export)";
export const SEEDED_IMPORT_COMMODITY = "E2E Frozen fish (seeded import)";

export function storageStatePath(user: (typeof STORED_SESSIONS)[number]): string {
  return join(__dirname, ".auth", `${user}.json`);
}

/** Loads .env.local for local runs (CI passes real env vars). */
export function loadLocalEnv(): void {
  const file = join(__dirname, "..", "..", ".env.local");
  if (existsSync(file)) process.loadEnvFile(file);
}

export async function login(page: Page, user: { email: string }, password = E2E_PASSWORD, path = "/login") {
  await page.goto(path);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

/** The form-level alert (excludes Next.js's route announcer, which also has role="alert"). */
export function formAlert(page: Page): Locator {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}

const ISO_LETTERS: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  let v = 10;
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    if (v % 11 === 0) v++;
    out[ch] = v++;
  }
  return out;
})();

/** A valid ISO 6346 number with a random serial, e.g. "TEST" + 6 digits + check digit. */
export function randomContainerNumber(owner = "TES"): string {
  const serial = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  const base = `${owner}U${serial}`;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (i < 4 ? ISO_LETTERS[base[i]!]! : Number(base[i])) * 2 ** i;
  return `${base}${(sum % 11) % 10}`;
}

/**
 * Waits until React has revealed every streamed Suspense boundary. While a route
 * with a loading state streams, the incoming content sits in a hidden `S:n`
 * container next to the visible page (React 19 batches reveals), so locators can
 * briefly match two copies.
 */
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('[hidden][id^="S:"]'), undefined, { timeout: 15_000 });
}

export async function gotoSettled(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await settle(page);
}
