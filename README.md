# CargoFlow Ghana

Freight forwarding, import/export shipment management, accounting and client tracking for Ghanaian freight forwarders. Multi-tenant by design (one company initially).

**Status:** Phase 0 (foundation) — app shell, design system, Supabase tooling and test harness. No business modules yet.

Stack: Next.js 16 · React 19 · TypeScript (strict) · Tailwind CSS 4 · shadcn/ui · Supabase (Postgres, Auth, Storage) · Recharts · Vitest · Playwright · Vercel.

## Quick start
See [docs/setup.md](docs/setup.md). Environment variables: [docs/environment.md](docs/environment.md). Deployment: [docs/deployment.md](docs/deployment.md). Decisions: [docs/adr](docs/adr).

## Layout
```
supabase/        migrations (source of truth), pgTAP tests
src/app/         routes — (app) = staff shell
src/components/  ui (shadcn), layout, data (reusable)
src/config/      navigation / module registry
src/lib/         env, supabase clients, money, (auth, audit in Phase 1)
tests/e2e/       Playwright
```
