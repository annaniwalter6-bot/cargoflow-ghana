# CargoFlow Ghana — Claude Handoff & Project Guide

> **Repository:** `https://github.com/annaniwalter6-bot/cargoflow-ghana`
> **Approved Architecture Doc:** `docs/architecture.md`
> **Setup / Env / Deploy Docs:** `docs/setup.md`, `docs/environment.md`, `docs/deployment.md`, `docs/adr/0001-foundations.md`

## 1. Product & Approved Decisions

CargoFlow Ghana is a multi-tenant freight forwarding, import/export shipment management, accounting, and client tracking platform initially deployed for one Ghanaian freight forwarding company.

### Confirmed Decisions (Do Not Re-ask or Violate)
- **Framework:** Next.js 16 (`src/proxy.ts` instead of `middleware.ts`), React 19, TypeScript strict (`noUncheckedIndexedAccess`, `noFallthroughCasesInSwitch`), Tailwind CSS 4, shadcn/ui (`radix-nova` preset), Zod 4, Supabase (PostgreSQL, Auth, Storage), Recharts, Vitest 5, Playwright.
- **Repository:** Dedicated repo `annaniwalter6-bot/cargoflow-ghana` (separate from `stageready`).
- **Currencies:** **GHS** (base currency; ISO code for GHC) and **USD** only. Monetary values use `numeric` in PostgreSQL and `BigInt` minor units in TypeScript (`src/lib/money`).
- **Roles (9 total):** `super_admin` (company-level Administrator), `managing_director`, `accountant`, `operations_manager`, `export_officer`, `import_officer`, `documentation_officer`, `operations_staff`, and `client`.
- **Financial Access:** Only `super_admin`, `managing_director`, and `accountant` may hold financial permissions (enforced in both TS catalogue and PostgreSQL triggers/RLS). Operational staff must never see the financial ledger or profitability.
- **Invoice Approval (Separation of Duties):** `accountant` can draft invoices; only `super_admin` and `managing_director` can approve/issue; the drafter cannot approve their own invoice; issued invoices are immutable.
- **Client Portal Isolation:** Clients only view their own shipments and issued invoices; cannot create bookings or edit shipments; isolated from internal staff accounts at the DB and route levels.
- **Accounting Integrity:** Shipment expenses and client receipts are recorded separately; recoverable client disbursements are never counted as forwarding revenue; all financial operations use DB transactions.
- **No Fabricated Data:** Never substitute hardcoded mock figures for real operational data. Placeholder KPIs must be explicitly labelled as awaiting operational data.
- **Security Rules:** Enforce authorization in backend + PostgreSQL RLS (never frontend-only). Never expose `SUPABASE_SECRET_KEY` or server env modules to client components (ESLint enforces this for `src/components/**`). Maintain an append-only audit trail for sensitive actions.
- **Design Direction:** Dark navy primary chrome, clean white/light-grey surfaces, restrained blue accents, compact readable tables, collapsible responsive sidebar, serious enterprise logistics aesthetic.
- **Phase 2 scope & decisions (owner, 2026-12-08):** requirements are the owner's prompt in `docs/phase-2-requirements.md` (source of truth); design in `docs/phase-2-plan.md`. References `CFG-IMP-YYYY-NNNNN` / `CFG-EXP-YYYY-NNNNN` (gap-free per company/direction/year); operational status Booked / In progress / On hold / Completed / Cancelled (milestones carry detail); a booking is a shipment in status Booked; sea freight (FCL/LCL); import officers manage only imports, export officers only exports (DB-enforced); CSV schedule import now, Excel later; credit terms are financial data (finance roles only); demurrage/detention tracked as days/deadlines only (no money in Phase 2).
- **Workflow Rule:** Work in phases. Each phase must pass all security, unit and E2E tests and be approved by the owner before it is merged to `main` and the next phase starts. Phase 1 was approved on 2026-12-08; Phase 2 is in progress.

---

## 2. Current Git State

- **`main` (`2c2a454`):** Phase 0 and Phase 1 complete, verified in CI and **approved by the owner on 2026-12-08** (typecheck, lint, 114 Vitest, build, `db:reset` + 113 pgTAP, 53 Playwright E2E).
- **`phase-2-wip` (this branch):** Phase 2 (Clients & Shipments) in progress. Merge to `main` only after Phase 2 passes all checks and the owner approves its verification report.
- CI runs on pushes to `main` and `phase-1-wip`, and on every pull request. Open a draft PR from `phase-2-wip` into `main` to run CI (never merge it without approval).

---

## 3. What Is Done on `phase-1-wip`

### Database & Security (Verified: 113/113 pgTAP tests pass via `npm run db:test`)
- `supabase/config.jsonc` — Auth configured: `site_url = http://localhost:3000`, `enable_signup = false`, `minimum_password_length = 10`, `password_requirements = "lower_upper_letters_digits"`, redirect URLs for ports 3000/3100/3200. *(Restart local Supabase after config edits so GoTrue picks them up.)*
- `supabase/migrations/20261205130000_core_tenancy.sql` — `companies`, `profiles`, `roles`, `permissions`, `role_permissions`, `company_members`, `clients`, `client_contacts`, `client_portal_users`, `audit_logs`, `system_settings`. All company-owned rows have `company_id`, composite FKs `(client_id, company_id)` where needed, `updated_at` triggers, RLS enabled on all tables, `anon` revoked.
- `supabase/migrations/20261205130100_rbac_catalogue.sql` — Financial-permission DB guard triggers + generated seed of 9 roles, 26 permissions, and role-permission matrix from `src/lib/auth/rbac-catalogue.ts` via `node scripts/gen-rbac-sql.mjs`.
- `supabase/migrations/20261205130200_security_guards_audit.sql` — Helper functions (`is_company_member`, `has_permission`, `portal_client_ids`, `is_portal_user_of_company`, `shares_company_with`), `auth.users` profile triggers, `company_id` immutability, member & portal exclusivity guards, last-super-admin protection, append-only `audit_logs`, `audit_row_change` triggers, `public.log_audit_event` RPC, `seed_company_defaults` trigger.
- `supabase/migrations/20261205130300_rls_policies.sql` — Least-privilege grants (including column-level `UPDATE(full_name, phone)` on `profiles`) and RLS policies for all tables.
- `supabase/tests/010_security.test.sql` & `000_foundation.test.sql` — Comprehensive pgTAP security test suite (113 passing tests).
- `src/types/database.ts` — Regenerated via `npm run db:types`.

### Auth, RBAC & Form Primitives (Written, Not Yet Wired/Tested)
- `src/lib/auth/rbac-catalogue.ts` & `src/lib/auth/permissions.ts` — Single source of truth for roles/permissions (`node scripts/gen-rbac-sql.mjs` syncs SQL).
- `src/lib/auth/routes.ts` — `isPublicPath`, `decideRoute`, `sanitizeNext`.
- `src/lib/auth/context.ts` — Server-only `getAuthContext` (`anonymous | no_access | staff | client`) and `logAuditEvent`.
  - **Known TypeScript error to fix first:** `src/lib/auth/context.ts:110` fails `npm run typecheck` with `Property 'id' / 'name' does not exist on type 'SelectQueryError<"could not find the relation between client_portal_users and companies">'` because `client_portal_users` has a composite FK `(client_id, company_id) -> clients(id, company_id)` rather than a direct FK to `companies` (join via `clients -> companies` or query `companies` directly).
- `src/lib/auth/guards.ts` — `requireStaff`, `checkPermission`.
- `src/lib/supabase/proxy.ts` — Fail-closed 503 if unconfigured; uses `getClaims()` + `decideRoute` for redirects while preserving cookies.
- `src/lib/forms.ts`, `src/components/forms/form-controls.tsx` — Form state helpers and reusable controls.
- `src/features/auth/{schemas.ts,actions.ts,components/auth-forms.tsx,components/profile-forms.tsx}` — Login, logout, forgot-password, reset-password, profile update, change-password server actions + forms + audit logging.
- `src/app/auth/callback/route.ts` — PKCE code exchange with sanitized `next`.
- `src/app/(auth)/{layout,login,forgot-password,reset-password,no-access}/page.tsx`.
- `src/config/navigation.ts` — Added `MODULE_PERMISSIONS`, `canAccessModule`, `getVisibleGroups`.
- Added shadcn components: `table`, `popover`, `textarea`.

---

## 4. Phase 1 Checklist — Status

All items done, verified and approved; merged to `main` on 2026-12-08.

1. ✅ `src/lib/auth/context.ts` portal lookup: `client_portal_users` has no direct FK to `companies`, so the company is read separately (RLS: `app.is_portal_user_of_company`).
2. ✅ Sidebar takes `permissions` (plain strings — icons can't cross the server/client boundary) + company name; topbar has user menu (initials, name, role, `/profile`, sign-out), honest empty notifications popover, breadcrumbs (`getBreadcrumbs`).
3. ✅ `(app)/layout.tsx` → `requireStaff()`; `(portal)/portal/{layout,page}.tsx` → `requireClient()`; `AccessDenied`; **every page re-checks** (`requireStaff`/`checkPermission`) because layouts don't protect pages in the App Router.
4. ✅ `DataTable` (server-rendered, URL-driven sort, `DataTableSkeleton`), `SearchFilterBar` (client, `q`/`status` in URL), `KpiCard` ("Awaiting operational data"; finance KPIs only for financial roles).
5. ✅ `/dashboard` (only live KPI: active clients), `/profile`, `/clients` (search/status/sort/pagination; search input stripped of PostgREST/LIKE metacharacters), `/clients/new` (`src/features/clients`, 23505 → field error, inputs echoed back on error), `/admin` (read-only company, members, roles), `/audit` (latest 100).
   - `MODULE_PERMISSIONS.admin` is now `members.view | settings.view` (was also `company.view`, which every staff role holds).
6. ✅ `scripts/create-company.mjs` (password via `BOOTSTRAP_ADMIN_PASSWORD`, rolls back on failure).
7. ✅ Vitest: `rbac-catalogue.test.ts` (parses the SQL seed), `routes.test.ts`, `navigation.test.ts`, `features/auth/schemas.test.ts`, `features/clients/schemas.test.ts`, `lib/forms.test.ts`.
8. ✅ Playwright: `setup` project (`tests/e2e/global.setup.ts`) seeds "E2E …" companies/users (local stack only) and stores sessions in `tests/e2e/.auth/`; specs `auth`, `rbac`, `clients`, `shell`. Session-mutating tests run on desktop only. Use `formAlert(page)` — Next's route announcer also has `role="alert"`.
9. ✅ CI: `e2e` job added; DB job keeps `gotrue` running and runs `db:reset` before `db:test`; CI retries lowered to 1 (local Auth allows 2 emails/hour).
10. ✅ README, `docs/setup.md`, `docs/environment.md` (`NEXT_PUBLIC_APP_URL` required in prod), `docs/adr/0002-phase-1-tenancy-auth-rbac.md`. ✅ Merged to `main` after owner approval.

### Known gaps (deliberately out of Phase 1 scope)
- No UI yet to invite staff, change roles, suspend members, edit/archive clients, manage contacts or grant portal access (DB + RLS support exist).
- Portal users have no profile/password-change page (password reset via email works).
- Multi-company switching for one user (first active membership is used).

---

## 4b. Phase 2 Checklist (on `phase-2-wip`, draft PR #2 into `main`)

1. ✅ **Database layer** (CI-verified: `db:reset` + 201 pgTAP = 6 foundation + 107 Phase 1 + 88 shipments):
   - `20261208120000_rbac_catalogue_sync_shipments.sql` — generated with `node scripts/gen-rbac-sql.mjs --sync`; replaces `shipments.create/update` with `shipments.manage_import` / `shipments.manage_export`. Catalogue changes always ship as a NEW `--sync` migration; `rbac-catalogue.test.ts` checks the newest one.
   - `20261208120100_shipments.sql` — `shipments` (gap-free `IMP/EXP-YYYY-NNNNN` via row-locked `shipment_reference_counters`, trigger-assigned; status starts `booked`), `shipment_status_events` (append-only, written by trigger), `containers` (ISO 6346 check digit in DB), `public.change_shipment_status(id, status, note)` (only way to change status; column grants block direct updates), `public.portal_list_shipments()` (client-safe columns; portal users cannot read the tables directly), transition rules in `app.shipment_transition_kind`, direction-scoped RLS via `app.can_manage_shipments`.
   - `src/types/database.ts` regenerated (taken from CI's `db:types` diff).
2. ⏳ TS domain module `src/features/shipments` (schemas, status labels per direction mirroring the SQL sequences + unit test that they match, ISO 6346 validator mirroring the DB, actions: create/edit/change status/containers).
3. ⏳ Pages: `/shipments` (list with search/direction/status/client filters), `/shipments/new`, `/shipments/[id]` (detail, timeline, containers), `/shipments/[id]/edit`; `/containers` (list across shipments); `/clients/[id]` (detail, edit, activate/deactivate, contacts, client's shipments).
4. ⏳ Portal: read-only shipment list from `portal_list_shipments()`.
5. ⏳ Dashboard: live "Active shipments" and "Containers at port" counts.
6. ⏳ Vitest + Playwright (direction enforcement in UI, booking → status flow, containers, portal list, client edit/contacts).
7. ⏳ Docs (ADR 0003), CI green, Phase 2 verification report → owner approval → merge.

**Local DB harness (when Docker is unavailable):** `pg_ctlcluster 16 main start`, then a stub of Supabase roles/`auth.uid()` + a pgTAP shim lets migrations and `supabase/tests/*.sql` run on plain PostgreSQL 16 for fast feedback. CI (real Supabase, PG17) remains the source of truth.

---

## 5. Useful Commands

```bash
npm run db:start        # Start local Supabase (API :54321, Mailpit :54324)
npm run db:reset        # Reapply all migrations cleanly
npm run db:test         # Run pgTAP security & schema tests (currently 201 passing on phase-2-wip)
npm run db:types        # Regenerate src/types/database.ts from local DB
node scripts/gen-rbac-sql.mjs  # Sync RBAC SQL migration from src/lib/auth/rbac-catalogue.ts
npm run typecheck       # tsc --noEmit
npm run lint            # ESLint
npm test                # Vitest unit tests
npm run test:e2e        # Playwright E2E tests (port 3100)
npm run check           # Combined typecheck + lint + test
```
