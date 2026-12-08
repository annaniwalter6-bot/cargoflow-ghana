// Generates the RBAC seed SQL from src/lib/auth/rbac-catalogue.ts.
// Usage: node scripts/gen-rbac-sql.mjs > /tmp/rbac-seed.sql
import { PERMISSION_DEFS, ROLE_DEFS, ROLE_PERMISSIONS } from "../src/lib/auth/rbac-catalogue.ts";

const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const out = [];

out.push("insert into public.roles (key, name, description, is_client, can_hold_financial, sort_order) values");
out.push(
  ROLE_DEFS.map(
    (r) => `  (${q(r.key)}, ${q(r.name)}, ${q(r.description)}, ${r.isClient}, ${r.canHoldFinancial}, ${r.sortOrder})`,
  ).join(",\n") + ";",
);
out.push("");
out.push("insert into public.permissions (key, description, category, is_financial) values");
out.push(
  PERMISSION_DEFS.map((p) => `  (${q(p.key)}, ${q(p.description)}, ${q(p.category)}, ${p.financial})`).join(",\n") + ";",
);
out.push("");
out.push("insert into public.role_permissions (role_id, permission_key)");
out.push("select r.id, v.permission_key from (values");
const tuples = [];
for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
  for (const p of perms) tuples.push(`  (${q(role)}, ${q(p)})`);
}
out.push(tuples.join(",\n"));
out.push(") as v(role_key, permission_key) join public.roles r on r.key = v.role_key;");

console.log(out.join("\n"));
