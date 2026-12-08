// Generates the RBAC seed SQL from src/lib/auth/rbac-catalogue.ts.
// Usage:
//   node scripts/gen-rbac-sql.mjs          > /tmp/rbac-seed.sql   (initial seed, as in *_rbac_catalogue.sql)
//   node scripts/gen-rbac-sql.mjs --sync   > /tmp/rbac-sync.sql   (idempotent full resync for a NEW migration
//                                                                  named *_rbac_catalogue_sync*.sql)
// Never edit an applied migration: catalogue changes ship as a new --sync migration.
// src/lib/auth/rbac-catalogue.test.ts checks the newest rbac migration against the catalogue.
import { PERMISSION_DEFS, ROLE_DEFS, ROLE_PERMISSIONS } from "../src/lib/auth/rbac-catalogue.ts";

const sync = process.argv.includes("--sync");
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const out = [];

out.push("insert into public.roles (key, name, description, is_client, can_hold_financial, sort_order) values");
out.push(
  ROLE_DEFS.map(
    (r) => `  (${q(r.key)}, ${q(r.name)}, ${q(r.description)}, ${r.isClient}, ${r.canHoldFinancial}, ${r.sortOrder})`,
  ).join(",\n") +
    (sync
      ? "\non conflict (key) do update set name = excluded.name, description = excluded.description,\n" +
        "  is_client = excluded.is_client, can_hold_financial = excluded.can_hold_financial, sort_order = excluded.sort_order;"
      : ";"),
);
out.push("");
out.push("insert into public.permissions (key, description, category, is_financial) values");
out.push(
  PERMISSION_DEFS.map((p) => `  (${q(p.key)}, ${q(p.description)}, ${q(p.category)}, ${p.financial})`).join(",\n") +
    (sync
      ? "\non conflict (key) do update set description = excluded.description, category = excluded.category,\n" +
        "  is_financial = excluded.is_financial;"
      : ";"),
);
out.push("");
if (sync) out.push("delete from public.role_permissions;");
out.push("insert into public.role_permissions (role_id, permission_key)");
out.push("select r.id, v.permission_key from (values");
const tuples = [];
for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
  for (const p of perms) tuples.push(`  (${q(role)}, ${q(p)})`);
}
out.push(tuples.join(",\n"));
out.push(") as v(role_key, permission_key) join public.roles r on r.key = v.role_key;");
if (sync) {
  out.push("");
  out.push(`delete from public.permissions where key not in (${PERMISSION_DEFS.map((p) => q(p.key)).join(", ")});`);
}

console.log(out.join("\n"));
