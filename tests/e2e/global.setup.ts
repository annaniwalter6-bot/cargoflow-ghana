import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { test as setup } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  CLIENT_ALPHA,
  CLIENT_BETA,
  CLIENT_OTHER_TENANT,
  COMPANY_A,
  SEEDED_EXPORT_COMMODITY,
  SEEDED_IMPORT_COMMODITY,
  COMPANY_B,
  E2E_COMPANY_PREFIX,
  E2E_EMAIL_DOMAIN,
  E2E_PASSWORD,
  STORED_SESSIONS,
  USERS,
  loadLocalEnv,
  login,
  storageStatePath,
} from "./support";

/**
 * Seeds an isolated E2E dataset with the service-role key (local Supabase
 * only) and stores a signed-in browser state per main role.
 *
 * Re-runnable: everything prefixed "E2E " / on the E2E email domain is
 * deleted first. Never point this at a real project.
 */

function adminClient(): SupabaseClient {
  loadLocalEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("E2E needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (local stack).");
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`Refusing to seed E2E data into a non-local Supabase (${host}).`);
  }
  return createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
}

function must<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) {
    throw new Error(`${what}: ${result.error?.message ?? "no data"}`);
  }
  return result.data as NonNullable<T>;
}

async function cleanUp(admin: SupabaseClient) {
  // Companies first: memberships, clients and portal links cascade.
  const del = await admin.from("companies").delete().like("name", `${E2E_COMPANY_PREFIX}%`);
  if (del.error) throw new Error(`cleanup companies: ${del.error.message}`);

  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`list users: ${error.message}`);
    for (const u of data.users) {
      if (u.email?.endsWith(`@${E2E_EMAIL_DOMAIN}`)) {
        const res = await admin.auth.admin.deleteUser(u.id);
        if (res.error) throw new Error(`delete user ${u.email}: ${res.error.message}`);
      }
    }
    if (data.users.length < 200) break;
  }
}

setup("seed E2E data and sign in each role", async ({ browser }) => {
  setup.setTimeout(120_000);
  const admin = adminClient();
  await cleanUp(admin);

  const roles = must(await admin.from("roles").select("id, key"), "roles");
  const roleId = (key: string) => {
    const r = roles.find((x) => x.key === key);
    if (!r) throw new Error(`role ${key} missing`);
    return r.id as string;
  };

  const companyA = must(await admin.from("companies").insert({ name: COMPANY_A }).select("id").single(), "company A");
  const companyB = must(await admin.from("companies").insert({ name: COMPANY_B }).select("id").single(), "company B");
  const companyId = { A: companyA.id as string, B: companyB.id as string };

  const clients = must(
    await admin
      .from("clients")
      .insert([
        { company_id: companyId.A, name: CLIENT_ALPHA, client_code: "E2E-ALPHA", client_type: "importer" },
        { company_id: companyId.A, name: CLIENT_BETA, client_code: "E2E-BETA", client_type: "exporter" },
        { company_id: companyId.B, name: CLIENT_OTHER_TENANT, client_code: "E2E-OTHER", client_type: "both" },
      ])
      .select("id, name"),
    "clients",
  );
  const alphaId = clients.find((c) => c.name === CLIENT_ALPHA)!.id as string;

  for (const user of Object.values(USERS)) {
    const created = await admin.auth.admin.createUser({
      email: user.email,
      password: E2E_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: user.fullName },
    });
    if (created.error || !created.data.user) throw new Error(`create ${user.email}: ${created.error?.message}`);
    const userId = created.data.user.id;

    const link =
      user.role === "client"
        ? await admin.from("client_portal_users").insert({ company_id: companyId[user.company], client_id: alphaId, user_id: userId })
        : await admin.from("company_members").insert({ company_id: companyId[user.company], user_id: userId, role_id: roleId(user.role) });
    if (link.error) throw new Error(`link ${user.email}: ${link.error.message}`);
  }

  // Phase 2: one export and one import shipment for client Alpha (references
  // and milestones are assigned by database triggers).
  const platformUser = must(
    await admin.from("profiles").select("id").eq("email", USERS.platform.email).single(),
    "platform admin profile",
  );
  const platform = await admin.from("platform_admins").insert({ user_id: platformUser.id });
  if (platform.error) throw new Error(`platform admin: ${platform.error.message}`);

  const seeded = await admin.from("shipments").insert([
    { company_id: companyId.A, client_id: alphaId, direction: "export", load_type: "fcl", commodity: SEEDED_EXPORT_COMMODITY },
    { company_id: companyId.A, client_id: alphaId, direction: "import", load_type: "fcl", commodity: SEEDED_IMPORT_COMMODITY },
  ]);
  if (seeded.error) throw new Error(`seed shipments: ${seeded.error.message}`);

  for (const key of STORED_SESSIONS) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, USERS[key]);
    const file = storageStatePath(key);
    mkdirSync(dirname(file), { recursive: true });
    await context.storageState({ path: file });
    await context.close();
  }
});
