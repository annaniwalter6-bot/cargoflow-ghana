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
- **`phase-1-wip` (this branch):** Phase 1 in progress. Database schema, RBAC, triggers, RLS, and 113 pgTAP security tests are **complete and passing**. Auth layer and forms are written; layout wiring, data components, Phase 1 pages, Vitest/Playwright tests, and docs updates remain.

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

## 4. Remaining Phase 1 Checklist (In Order)

1. **Fix `src/lib/auth/context.ts:110`** PostgREST relation query so `npm run typecheck` passes cleanly.
2. **Layout components:**
   - Update `src/components/layout/app-sidebar.tsx` to accept visible navigation groups (`getVisibleGroups(permissions)`) and company name.
   - Update `src/components/layout/app-topbar.tsx` with user profile menu (avatar/initials, name, role, `/profile` link, sign-out form via `logoutAction`), notification popover (honest empty state—no fake notifications), and breadcrumbs.
3. **App & Portal layouts + RBAC guards:**
   - Update `src/app/(app)/layout.tsx` to call `requireStaff()` (redirects: anonymous → `/login`, client → `/portal`, no_access → `/no-access`) and pass user/company/permissions to sidebar & topbar.
   - Create `src/app/(portal)/portal/{layout.tsx,page.tsx}` (client-only; redirects staff → `/dashboard`; displays own client record(s) via RLS; clearly notes portal tracking arrives in a later phase).
   - Add an `AccessDenied` component and enforce `MODULE_PERMISSIONS` in `src/app/(app)/[module]/page.tsx`.
4. **Reusable data components:**
   - `src/components/data/data-table.tsx` (generic shadcn table with empty/loading states and optional sort).
   - `src/components/data/search-filter-bar.tsx` (client component syncing `q`/`status` to URL search params).
   - `src/components/data/kpi-card.tsx` (clearly marked "Awaiting operational data"; finance KPIs gated on financial permissions; zero fabricated numbers).
5. **Phase 1 pages:**
   - `/dashboard` — Placeholder KPI shell + existing live Supabase connection status card.
   - `/profile` — `ProfileForm` + `ChangePasswordForm`.
   - `/clients` & `/clients/new` — Client list (RLS + search/status filter + `DataTable`) and create form (`src/features/clients/{schemas,actions}.ts`, deriving `company_id`/`created_by` from auth context, handling duplicate `client_code` SQLSTATE `23505`, requiring `clients.create`).
   - `/admin` — Read-only team members, roles, and company info (gated on admin/member view permissions).
   - `/audit` — Recent audit logs (gated on `audit.view`).
6. **Bootstrap script:** `scripts/create-company.mjs` using `SUPABASE_SECRET_KEY` to create initial company + confirmed auth user + `super_admin` membership (for first deployment and E2E seeding).
7. **Vitest unit tests:**
   - `rbac-catalogue.test.ts` (assert TS catalogue matches `supabase/migrations/*rbac_catalogue.sql`, financial perms restricted to 3 financial roles, `invoices.approve` only on `super_admin` + `managing_director`, all 9 roles present).
   - `routes.test.ts` (`decideRoute`, `isPublicPath`, `sanitizeNext` open-redirect cases like `//evil.com`, `/\`, absolute URLs).
   - Auth schema tests, navigation filtering tests, form helper tests.
8. **Playwright E2E tests:**
   - Seed test company + users (`super_admin`, `accountant`, `operations_staff`, `client` portal user) via admin API in global setup.
   - Verify: unauthenticated redirect to `/login?next=…`, bad login generic error, staff login/logout, ops staff cannot see Finance nav & `/finance` shows `AccessDenied`, accountant sees Finance, client redirected to `/portal` and blocked from `/dashboard`, client sees only own client, forgot-password + reset-password flow via local Mailpit (`http://127.0.0.1:54324/api/v1/messages`), profile update.
   - Update `tests/e2e/shell.spec.ts` to log in before visiting `/dashboard`.
9. **Verify everything & CI:**
   - Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run db:reset && npm run db:test`, `npm run test:e2e`.
   - Check `.github/workflows/ci.yml` DB job container exclusions so `010_security.test.sql` (which uses `auth.users`) passes in GitHub Actions.
10. **Update docs & report:**
    - Update `README.md`, `docs/setup.md`, `docs/environment.md` (`NEXT_PUBLIC_APP_URL` required in prod), and add a Phase 1 ADR.
    - Merge/push to `main` only after all checks pass, then present the Phase 1 verification report (completed features, incomplete items, external credentials needed, next recommended phase) before starting Phase 2.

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
