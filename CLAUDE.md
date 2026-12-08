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
- **Workflow Rule:** Work in phases. Do **not** start Phase 2 (shipment management) until Phase 1 passes all security, unit, and E2E tests and is verified by the user.

---

## 2. Current Git State

- **`main` (`3b05ef3`):** Phase 0 complete and verified (Next 16, shadcn/ui, design system tokens in `src/app/globals.css`, money library, env validation, Supabase clients, app shell, CI workflow, docs, 14 Vitest tests, 6 pgTAP tests, 8 Playwright tests).
- **`phase-1-wip` (this branch):** Phase 1 checklist complete and verified in GitHub Actions (typecheck, lint, 114 Vitest, build, `db:reset` + 113 pgTAP, 53 Playwright E2E). **Awaiting the owner's approval of the Phase 1 verification report.** Do not merge to `main` or start Phase 2 until the owner approves.
- Verification runs used a scratch branch `phase-1-verify` with draft PR #1 into `phase-1-wip` (the agent workspace could not install npm packages or pull Docker images). CI also runs on pushes to `phase-1-wip`.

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

Items 1–9 are **done and verified**; item 10 is done except the merge to `main`, which waits for owner approval.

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
10. ✅ README, `docs/setup.md`, `docs/environment.md` (`NEXT_PUBLIC_APP_URL` required in prod), `docs/adr/0002-phase-1-tenancy-auth-rbac.md`. ⏳ Merge to `main` only after owner approval.

### Known gaps (deliberately out of Phase 1 scope)
- No UI yet to invite staff, change roles, suspend members, edit/archive clients, manage contacts or grant portal access (DB + RLS support exist).
- Portal users have no profile/password-change page (password reset via email works).
- Multi-company switching for one user (first active membership is used).

---

## 5. Useful Commands

```bash
npm run db:start        # Start local Supabase (API :54321, Mailpit :54324)
npm run db:reset        # Reapply all migrations cleanly
npm run db:test         # Run pgTAP security & schema tests (currently 113 passing)
npm run db:types        # Regenerate src/types/database.ts from local DB
node scripts/gen-rbac-sql.mjs  # Sync RBAC SQL migration from src/lib/auth/rbac-catalogue.ts
npm run typecheck       # tsc --noEmit
npm run lint            # ESLint
npm test                # Vitest unit tests
npm run test:e2e        # Playwright E2E tests (port 3100)
npm run check           # Combined typecheck + lint + test
```
