# CargoFlow Ghana

Freight forwarding, import/export shipment management, accounting and client tracking for Ghanaian freight forwarders. Multi-tenant by design (one company initially).

**Status:** Phase 1 (tenancy, auth, RBAC, audit) — company workspaces, staff sign-in and password recovery, role-based navigation and page guards backed by PostgreSQL RLS, client records, a separate client portal, read-only administration and an append-only audit log. Shipments and finance modules start in Phase 2+.

Stack: Next.js 16 · React 19 · TypeScript (strict) · Tailwind CSS 4 · shadcn/ui · Supabase (Postgres, Auth, Storage) · Recharts · Vitest · Playwright · Vercel.

## Quick start
See [docs/setup.md](docs/setup.md). Environment variables: [docs/environment.md](docs/environment.md). Deployment: [docs/deployment.md](docs/deployment.md). Decisions: [docs/adr](docs/adr).

## Layout
```
supabase/        migrations (source of truth), pgTAP tests
src/app/         routes — (auth) sign-in pages, (app) staff shell, (portal)/portal client portal
src/components/  ui (shadcn), layout, data (reusable)
src/config/      navigation / module registry
src/features/     domain modules (auth, clients): server actions, zod schemas, forms
src/lib/         env, supabase clients, money, auth (context, guards, RBAC catalogue)
scripts/         create-company.mjs (first company + Super Administrator), gen-rbac-sql.mjs
tests/e2e/       Playwright
```

## First company
Sign-up is disabled. Create the first workspace and its Super Administrator with the service-role key (trusted machine only):
```bash
BOOTSTRAP_ADMIN_PASSWORD='…' node scripts/create-company.mjs --company "Acme Freight Ltd" --email admin@acme.com.gh --name "Ama Mensah"
```
