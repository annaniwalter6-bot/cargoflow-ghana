import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ALL_PERMISSIONS,
  FINANCIAL_PERMISSIONS,
  FINANCIAL_ROLE_KEYS,
  PERMISSION_DEFS,
  ROLE_DEFS,
  ROLE_KEYS,
  ROLE_PERMISSIONS,
  roleHasPermission,
} from "./rbac-catalogue";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");

function loadSeedSql(): string {
  const file = readdirSync(MIGRATIONS_DIR).find((f) => f.endsWith("_rbac_catalogue.sql"));
  if (!file) throw new Error("rbac_catalogue migration not found");
  return readFileSync(join(MIGRATIONS_DIR, file), "utf8");
}

/** Returns the text of the VALUES list following `marker`, up to the terminating `;` / `)` as`. */
function section(sql: string, marker: string, end: string): string {
  const start = sql.indexOf(marker);
  if (start === -1) throw new Error(`marker not found: ${marker}`);
  const stop = sql.indexOf(end, start);
  return sql.slice(start + marker.length, stop);
}

const STR = "'((?:[^']|'')*)'";
const unq = (s: string) => s.replaceAll("''", "'");

function parseSeed(sql: string) {
  const roles = [
    ...section(sql, "insert into public.roles", ";").matchAll(
      new RegExp(`\\(${STR},\\s*${STR},\\s*${STR},\\s*(true|false),\\s*(true|false),\\s*(\\d+)\\)`, "g"),
    ),
  ].map((m) => ({
    key: unq(m[1]!),
    name: unq(m[2]!),
    description: unq(m[3]!),
    isClient: m[4] === "true",
    canHoldFinancial: m[5] === "true",
    sortOrder: Number(m[6]),
  }));

  const permissions = [
    ...section(sql, "insert into public.permissions", ";").matchAll(
      new RegExp(`\\(${STR},\\s*${STR},\\s*${STR},\\s*(true|false)\\)`, "g"),
    ),
  ].map((m) => ({ key: unq(m[1]!), description: unq(m[2]!), category: unq(m[3]!), financial: m[4] === "true" }));

  const grants = [
    ...section(sql, "insert into public.role_permissions", ") as v(role_key, permission_key)").matchAll(
      new RegExp(`\\(${STR},\\s*${STR}\\)`, "g"),
    ),
  ].map((m) => `${unq(m[1]!)}:${unq(m[2]!)}`);

  return { roles, permissions, grants };
}

describe("RBAC catalogue ↔ SQL seed", () => {
  const seed = parseSeed(loadSeedSql());

  it("seeds exactly the roles defined in TypeScript", () => {
    expect(seed.roles).toEqual(ROLE_DEFS.map((r) => ({ ...r })));
  });

  it("seeds exactly the permissions defined in TypeScript", () => {
    expect(seed.permissions).toEqual(PERMISSION_DEFS.map((p) => ({ ...p })));
  });

  it("seeds exactly the role → permission matrix defined in TypeScript", () => {
    const expected = Object.entries(ROLE_PERMISSIONS).flatMap(([role, perms]) => perms.map((p) => `${role}:${p}`));
    expect([...seed.grants].sort()).toEqual([...expected].sort());
    expect(new Set(seed.grants).size).toBe(seed.grants.length);
  });
});

describe("RBAC catalogue rules", () => {
  it("defines all 9 approved roles", () => {
    expect([...ROLE_KEYS].sort()).toEqual(
      [
        "super_admin",
        "managing_director",
        "accountant",
        "operations_manager",
        "export_officer",
        "import_officer",
        "documentation_officer",
        "operations_staff",
        "client",
      ].sort(),
    );
  });

  it("allows financial permissions only on super_admin, managing_director and accountant", () => {
    expect([...FINANCIAL_ROLE_KEYS].sort()).toEqual(["accountant", "managing_director", "super_admin"]);
    for (const role of ROLE_KEYS) {
      const financial = ROLE_PERMISSIONS[role].filter((p) => FINANCIAL_PERMISSIONS.includes(p));
      if (!FINANCIAL_ROLE_KEYS.includes(role)) expect(financial, role).toEqual([]);
    }
  });

  it("restricts invoices.approve to super_admin and managing_director (separation of duties)", () => {
    const approvers = ROLE_KEYS.filter((r) => roleHasPermission(r, "invoices.approve"));
    expect(approvers.sort()).toEqual(["managing_director", "super_admin"]);
    expect(roleHasPermission("accountant", "invoices.draft")).toBe(true);
  });

  it("gives the client role no staff permissions", () => {
    expect(ROLE_PERMISSIONS.client).toEqual([]);
  });

  it("only grants permissions that exist, without duplicates", () => {
    for (const role of ROLE_KEYS) {
      const perms = ROLE_PERMISSIONS[role];
      expect(new Set(perms).size, role).toBe(perms.length);
      for (const p of perms) expect(ALL_PERMISSIONS, `${role}:${p}`).toContain(p);
    }
  });

  it("gives super_admin every permission", () => {
    expect([...ROLE_PERMISSIONS.super_admin].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });
});
