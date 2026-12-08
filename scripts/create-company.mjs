#!/usr/bin/env node
// Bootstraps a company workspace with its first Super Administrator.
//
// Usage:
//   BOOTSTRAP_ADMIN_PASSWORD='…' node scripts/create-company.mjs \
//     --company "Acme Freight Ltd" --email admin@acme.com.gh --name "Ama Mensah"
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the environment
// (or .env.local). The password is taken from BOOTSTRAP_ADMIN_PASSWORD — never
// a CLI flag — so it does not end up in shell history or process listings.
//
// Uses the service-role key, which bypasses RLS: run it only from a trusted
// machine. On any failure it rolls back what it created.
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { createClient } from "@supabase/supabase-js";

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/;

function fail(message) {
  console.error(`create-company: ${message}`);
  process.exit(1);
}

/**
 * Creates company + confirmed auth user + super_admin membership.
 * Exported for reuse (e.g. E2E seeding). Throws on failure after rolling back.
 */
export async function createCompanyWithAdmin(admin, { company, email, password, fullName, role = "super_admin" }) {
  const { data: roleRow, error: roleError } = await admin.from("roles").select("id").eq("key", role).single();
  if (roleError || !roleRow) throw new Error(`role "${role}" not found — have the migrations been applied?`);

  const { data: companyRow, error: companyError } = await admin
    .from("companies")
    .insert({ name: company })
    .select("id")
    .single();
  if (companyError || !companyRow) throw new Error(`could not create company: ${companyError?.message}`);

  const { data: userData, error: userError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (userError || !userData.user) {
    await admin.from("companies").delete().eq("id", companyRow.id);
    throw new Error(`could not create user: ${userError?.message}`);
  }

  const { error: memberError } = await admin
    .from("company_members")
    .insert({ company_id: companyRow.id, user_id: userData.user.id, role_id: roleRow.id });
  if (memberError) {
    await admin.from("companies").delete().eq("id", companyRow.id);
    await admin.auth.admin.deleteUser(userData.user.id);
    throw new Error(`could not create membership: ${memberError.message}`);
  }

  return { companyId: companyRow.id, userId: userData.user.id };
}

async function main() {
  const { values } = parseArgs({
    options: {
      company: { type: "string" },
      email: { type: "string" },
      name: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log('BOOTSTRAP_ADMIN_PASSWORD=… node scripts/create-company.mjs --company "Name" --email you@x.com --name "Full Name"');
    return;
  }

  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (see docs/environment.md).");

  const company = values.company?.trim();
  const email = values.email?.trim().toLowerCase();
  const fullName = values.name?.trim() ?? "";
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";
  if (!company || company.length < 2) fail("--company is required (2–200 characters).");
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("--email must be a valid email address.");
  if (!PASSWORD_RULE.test(password)) {
    fail("BOOTSTRAP_ADMIN_PASSWORD must be 10–128 characters with upper-case, lower-case and a number.");
  }

  const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const { companyId, userId } = await createCompanyWithAdmin(admin, { company, email, password, fullName });
    console.log(`Created company "${company}" (${companyId}) with Super Administrator ${email} (${userId}).`);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }
}

// Run only when executed directly (not when imported).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
