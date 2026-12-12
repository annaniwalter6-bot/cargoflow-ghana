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
- **Client Portal Isolation:** Clients only view their own shipments and issued invoices; they may **submit booking requests** (owner decision 2026-12-09, via client-safe `portal_*` functions) but cannot create or edit shipments; isolated from internal staff accounts at the DB and route levels.
- **Accounting Integrity:** Shipment expenses and client receipts are recorded separately; recoverable client disbursements are never counted as forwarding revenue; all financial operations use DB transactions.
- **No Fabricated Data:** Never substitute hardcoded mock figures for real operational data. Placeholder KPIs must be explicitly labelled as awaiting operational data.
- **Security Rules:** Enforce authorization in backend + PostgreSQL RLS (never frontend-only). Never expose `SUPABASE_SECRET_KEY` or server env modules to client components (ESLint enforces this for `src/components/**`). Maintain an append-only audit trail for sensitive actions.
- **Design Direction:** Dark navy primary chrome, clean white/light-grey surfaces, restrained blue accents, compact readable tables, collapsible responsive sidebar, serious enterprise logistics aesthetic.
- **Phase 2 scope & decisions (owner, 2026-12-08):** requirements are the owner's prompt in `docs/phase-2-requirements.md` (source of truth); design in `docs/phase-2-plan.md`. References `CFG-IMP-YYYY-NNNNN` / `CFG-EXP-YYYY-NNNNN` (gap-free per company/direction/year); operational status Booked / In progress / On hold / Completed / Cancelled (milestones carry detail); a booking is a shipment in status Booked; sea freight (FCL/LCL); import officers manage only imports, export officers only exports (DB-enforced); CSV schedule import now, Excel later; credit terms are financial data (finance roles only); demurrage/detention tracked as days/deadlines only (no money in Phase 2).
- **Workflow Rule:** Work in phases. Each phase must pass all security, unit and E2E tests and be approved by the owner before it is merged to `main` and the next phase starts. Phases 1, 2, 3 and 3.1 (VAT/NHIL/GETFund split) were approved on 2026-12-08; Phase 4 (finance screens, Tasks 1, 2, 3, 5, 6; no Task 4 prompt was received) was approved, merged and deployed to staging on 2026-12-09. Phase 5 (booking cases) steps 1–3 (client booking requests, staff booking inbox, tabbed case file + stakeholders) were approved, merged (PR #10) and deployed to staging on 2026-12-09. Phase 5 steps 4–8 (depot entry, VGM & B/L, expenses, per-shipment report, CEO overview + season report) were approved, merged (PR #17) and deployed to staging on 2026-12-10 (see §4l). Phase 5 is complete. UX principle from the owner: simple, easy to navigate, professional.

---

## 2. Current Git State

- **`main`:** Phases 0–6 approved and merged (latest: Phase 5 steps 4–8, PR #17, 2026-12-10). CI: typecheck, lint, 301 Vitest, build, 929 pgTAP, Playwright E2E (156 passed). Staging DB has all migrations through `20261210130000` (schema fingerprint matches a local build: 56 tables, 697 columns, 138 policies, seed 9/32/128).
- **Staging:** Supabase `cargoflow-ghana-staging` (ref `ignkuyowcpdpazimsbvc`, London) + Vercel project `cargoflow-ghana` (team `mr-ami-groupe`, functions in `lhr1`). Migrations are applied with the Supabase connector and the migration history is kept aligned to repo versions. All Vercel environments currently point at the STAGING database; create a separate production project before real use. Details: project doc `staging-environment.md`.
- CI runs on pushes to `main` and `phase-2-wip`, and on every pull request. Open a draft PR from the work branch into `main` to run CI (never merge it without approval).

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

## 4b. Phase 2 Checklist (approved; merged to `main`)

Requirements: `docs/phase-2-requirements.md` (owner prompt). Design: `docs/phase-2-plan.md`.

1. ✅ **Database layer** — CI-verified on real Supabase: `db:reset` + **309 pgTAP** (6 foundation + 107 Phase 1 + 108 shipments/workflows + 88 logistics).
   - `…120000_rbac_catalogue_sync_shipments.sql` (generated `--sync`): `shipments.manage_import|manage_export`, `workflows.manage`, `vessels.view|manage`.
   - `…120100_reference_data_clients.sql`: helpers (`can_manage_shipments`, `can_manage_any_shipments`, `is_active_member`, `today_gh`, ISO 6346 + IMO validators, `try_uuid`), `shipping_lines`, `clients.client_kind`, **`client_credit_terms` (finance.view/manage only)**.
   - `…120200_shipments_workflows.sql`: `shipments` (CFG refs, status booked/in_progress/on_hold/completed/cancelled, all prompt fields), status history, `milestone_templates` (seeded per company; `workflows.manage`; deactivate not delete), `shipment_milestones` (copied on insert; required vs optional; responsible person may progress own milestone), append-only `shipment_milestone_events`, `change_shipment_status()` (note for on_hold/cancelled; completion needs required milestones).
   - `…120300_containers.sql`: container master, `shipment_containers` (seal, free days), append-only `container_events` (void with reason), view `shipment_container_tracking` (security_invoker; demurrage/detention days & states), `portal_list_shipments()`.
   - `…120400_vessel_schedules.sql`: schedules + append-only change history, shipment link (copies vessel/voyage), `import_vessel_schedules()` (invoker, all-or-nothing upsert).
   - `…120500_tasks.sql`, `…120600_shipment_documents.sql` (private bucket `shipment-documents`, path `company/shipment/file`, Storage RLS).
   - `src/types/database.ts` regenerated from CI's `db:types` diff.
2. ✅ Feature modules + server actions: `src/features/{clients,shipments,vessels,tasks,workflows,dashboard}` (every action re-checks permissions; RLS re-enforces). Vocabulary in `shipments/constants.ts` is unit-tested against the SQL CHECK lists and transition function.
3. ✅ Pages: `/shipments` (+`new`, `[id]`, `[id]/edit`), `/containers` (alerts / active / in transit), `/vessels` (+`new`, `[id]`, `import`), `/tasks`, `/clients/[id]` (+`edit`; contacts; credit terms for finance roles only), `/admin/workflows`, live dashboard, real alerts in the notifications popover, portal shipment list, `/api/documents/[id]` (60 s signed URL, audited).
4. ✅ Tests: Vitest 171 (12 files); Playwright `phase2.spec.ts` (+Phase 1 specs). Session/data-changing tests run on desktop only.
5. ✅ ADR 0003 (`docs/adr/0003-phase-2-shipments-logistics.md`). ✅ Approved and merged to `main` on 2026-12-08.

### Phase 2 known gaps / deferred (reported to owner)
- Excel (.xlsx) schedule import (CSV works; owner chose "CSV now").
- MPS Ghana / ICUMS feeds: adapters declared "not configured" until authorised access exists.
- Document upload/download is covered by DB + Storage policy tests, not yet by a browser E2E test.
- No UI to edit a container master record after creation, or to edit a task's title/deadline after creation (DB supports both).
- Alerts are in-app only (no email/SMS); demurrage/detention tracked in days, no charges.

### Gotchas learned in Phase 2
- Required-field labels end with `*`: in Playwright use regexes like `getByLabel(/^Client\*?$/)`, not `exact: true`.
- React 19 resets forms submitted via the `action` prop to their first-render defaults. Any form that edits an existing record (status control, milestone rows, task status) must submit via `onSubmit` + `startTransition` and be keyed on the stored values; otherwise a second save can silently revert data.
- Trigger-assigned NOT NULL columns need a DB default (e.g. `shipments.reference default ''`) so generated insert types don't require them.
- `"use server"` files may only export async functions (keep schemas elsewhere).

## 4c. Phase 3 — Finance foundation (approved; merged to `main`; DB only)

Design and decisions: `docs/adr/0004-phase-3-finance-foundation.md`.
- Migrations `20261209100000_finance_reference.sql` (currencies, append-only `exchange_rates`, `document_sequences`, chart of accounts `ledger_accounts` with system keys, `expense_categories`, `suppliers`, per-company seeding, financial audit visibility), `…100100_finance_journal.sql` (journal entries/lines, balance enforcement, post/reverse), `…100200_finance_documents.sql` (invoices + items + workflow RPCs, client payments + allocations + FX differences, expenses incl. disbursements, supplier payments, reversals).
- Tests: `supabase/tests/040_finance.test.sql` (198 assertions incl. Phase 3.1 tax).
- Phase 3.1 tax: `tax_codes` (STD/ZERO/EXEMPT), effective-dated append-only `tax_rates` (VAT 15, NHIL 2.5, GETFund 2.5 from 2026-01-01, Act 1151), `invoice_items.tax_code_id` + computed `tax_amount`, `invoice_item_taxes` breakdown, separate payables 2200/2210/2220; issue refuses stale rates.
- Rules: money `numeric(18,2)`; every document posts a balanced journal; corrections only by reversal; disbursements post to asset 1150, never revenue; drafter cannot approve/issue; finance tables need `finance.*`/`invoices.*` (finance roles only); financial audit rows need `finance.view`.
- Gotcha: child tables (lines/items/allocations) need a **direct** `company_id → companies on delete cascade` FK or deleting a company fails on composite NO ACTION FKs.
- Internal flag: finance RPCs/triggers set `app.finance_rpc='on'` (transaction-local) to perform controlled updates; guards reject direct edits otherwise.

**Local DB harness (when Docker is unavailable):** `pg_ctlcluster 16 main start`, then a stub of Supabase roles/`auth.uid()` + a pgTAP shim lets migrations and `supabase/tests/*.sql` run on plain PostgreSQL 16 for fast feedback. CI (real Supabase, PG17) remains the source of truth.

---

## 4d. Phase 4 Task 1 — Invoice screens (approved; merged to `main` 2026-12-09)

Design: `docs/adr/0005-phase-4-invoice-screens.md`. No migrations. `src/features/invoices/` (constants, schemas, queries, actions, components) and `/invoices` (list), `/invoices/new`, `/invoices/[id]`, `/invoices/[id]/edit` (drafts only), `/invoices/[id]/preview`. Totals/tax/numbers always come from the DB. No submit/approve UI yet (later task). E2E: `tests/e2e/invoices.spec.ts` (uses anon-key user clients to drive submit/approve/issue RPCs for the read-only test).

## 4e. Phase 4 Task 2 — Approval & issuance (approved; merged to `main` 2026-12-09)

Design: `docs/adr/0006-phase-4-invoice-approval.md`. No migrations. `features/invoices/{workflow-actions,history,pdf}.ts`, `components/{invoice-workflow,invoice-approval}.tsx`, `/invoices/approvals`, `GET /api/invoices/[id]/pdf`, `src/lib/pdf/simple-pdf.ts` (no PDF dependency available). History comes from `audit_logs` (needs finance.view). E2E: `tests/e2e/invoice-approval.spec.ts`; shared API helpers in `tests/e2e/finance-helpers.ts`.

## 4f. Phase 4 Task 3 — Client payments & receipts (approved; merged to `main` 2026-12-09)

Design: `docs/adr/0007-phase-4-client-payments.md`. Migration `20261209110000_finance_payment_recording.sql` (`record_client_payment` atomic + idempotent via `client_payments.submission_id`, `allocate_client_payment`); pgTAP `050_payments.test.sql`. `src/features/payments/`, `/payments` (+`new`, `[id]`), `GET /api/payments/[id]/receipt`, invoice page payment history. E2E: `tests/e2e/payments.spec.ts`.

## 4g. Phase 4 Task 5 — Client portal invoices (approved; merged to `main` 2026-12-09)

Design: `docs/adr/0008-phase-4-portal-invoices.md`. Migration `20261209120000_portal_invoices.sql` (client-safe SECURITY DEFINER `portal_*` functions; no RLS on finance tables for portal users); pgTAP `060_portal_invoices.test.sql`. `src/features/portal/`, `/portal/invoices` (+`[id]`), `/portal/payments`, `GET /api/portal/invoices/[id]/pdf`, portal tabs. E2E: `tests/e2e/portal-invoices.spec.ts` with fixtures in `tests/e2e/portal-fixtures.ts`.

## 4h. Phase 4 Task 6 — Financial dashboard & validation (approved; merged to `main` 2026-12-09)

Design: `docs/adr/0009-phase-4-financial-dashboard.md`. Migration `20261209130000_finance_dashboard.sql` (`finance_dashboard()` aggregate, finance.view only); pgTAP `070_finance_dashboard.test.sql`. `src/features/finance-dashboard/`, `/dashboard/finance`, live finance cards on `/dashboard`. E2E: `tests/e2e/finance-workflow.spec.ts` (full workflow + dashboard security). No expense UI yet (no Task 4 prompt).

## 4i. Phase 5 steps 1–3 — Booking requests & case file (approved; merged to `main` 2026-12-09)

Design: `docs/adr/0010-phase-5-booking-requests-case-file.md`. Migration `20261209140000_booking_requests.sql` (`booking_requests` BR-YYYY-NNNNN, portal submit/list/cancel functions, staff pick_up/accept/decline RPCs — accept inserts the shipment so all shipment triggers apply; `shipment_parties` stakeholders); pgTAP `080_booking_requests.test.sql` (74). `src/features/bookings/`, `/bookings` (+`[id]`), `/portal/bookings` (+`new`), `/shipments/[id]` is now a tabbed case file (`?tab=overview|milestones|containers|documents|tasks|activity`; E2E helper `openTab`). Sidebar badges via `AppSidebar badges` (from the `booking-requests` topbar alert count). E2E: `tests/e2e/bookings.spec.ts`.

## 4j. MPS berthing schedule from email (approved; merged PR #11 and live on staging 2026-12-09)

Design: `docs/adr/0011-mps-berthing-schedule-email-import.md`. Owner request 2026-12-09: update vessel schedules automatically from the daily MPS Tema T3 berthing schedule PDF that arrives in the owner's Gmail (forwarded by a Maersk contact, ~16:00–21:00 GMT). Reader `src/features/vessels/mps-berthing.ts` (no imports; fixtures in `__fixtures__/`), CLI `node --experimental-strip-types scripts/mps-berthing.mjs <pdf> --company-id … --ref … [--json]` (needs `pdftotext`) prints SQL for `app.import_mps_berthing_schedule()` (service role/owner only; idempotent per email; stale reports ignored by the PDF footer print time, never by file name). Migration `20261209150000_mps_berthing_import.sql`; pgTAP `090_mps_berthing_import.test.sql` (46). Source `mps_email`; the MPS API provider stays not configured. Scheduled task "MPS berthing schedule import" (`trig_015EMzKGiHNRsfLFQq87g23X`, weekdays 07:20/17:20/19:20/21:20 Africa/Accra) reads only that sender's emails (Gmail read-only) and runs the generated SQL on staging for Pincale Bridge (`c47e9f9e-f1a7-4c09-8fcb-d8965fd12b73`). The 8 Dec report was imported manually (33 vessels).

Vessel Schedules filters (PR #12, merged and live 2026-12-09, no migration): `src/features/vessels/list-params.ts` — shipping line dropdown, search also matches line names, status at port, default view `current` (not departed; departed = ATD or ETD more than a day past, because MPS never reports sailing times), `gate=48h` cut-off filter. Combined `or` groups use `andOfOrs()` with double-quoted values. E2E `tests/e2e/vessels.spec.ts`.

Shared MPS schedule (ADR 0013, merged PR #14 and live on staging 2026-12-09): migration `20261210110000_shared_mps_schedule.sql` (`mps_berthing_reports`, `app.import_mps_berthing_schedule_all()` applies each report to every active company, `app.apply_latest_mps_schedule()` runs when a company is approved/reactivated); pgTAP `110_shared_mps_schedule.test.sql` (26). Script flag `--all-companies`; the scheduled task uses it since 2026-12-09 (skip check: any `schedule_import_runs` row with that reference). The 8 Dec report was stored in `mps_berthing_reports` so newly approved companies receive it.

Documents register (ADR 0014, merged PR #15 and live on staging 2026-12-09, no migration): `/documents` (all company documents, search incl. shipment ref/booking/commodity/client, type / direction / period filters, upload to any open shipment via `QuickDocumentUpload` → existing `DocumentUploadForm`); `src/features/documents/`; E2E `tests/e2e/documents.spec.ts` (first browser upload/download test). The shell placeholder test now uses `/compliance`.

Customs & Port (ADR 0015, merged PR #16 and live on staging 2026-12-09): RBAC sync `20261210115900_rbac_catalogue_sync_compliance.sql` (`compliance.view` all staff, `compliance.manage` documentation officer / MD / super admin — owner decision), migration `20261210120000_customs_port.sql` (`customs_declarations`, `shipment_permits`, `shipment_clearance`, function `shipment_compliance(company_id)`; no money columns); pgTAP `120_customs_port.test.sql` (44). `src/features/compliance/`, case file tab `?tab=customs`, `/compliance`. E2E `tests/e2e/customs.spec.ts`. Shell placeholder test now uses `/reports`.

## 4l. Phase 5 steps 4–8 — Depot, VGM & B/L, expenses, reports (approved; merged PR #17 and live on staging 2026-12-10)

Design: `docs/adr/0016-phase-5-depot-vgm-expenses-reports.md`. Owner: "build what's left" (2026-12-10).
- RBAC sync `20261210125900_rbac_catalogue_sync_depot.sql`: `containers.record` (Operations Staff = field officers, ops manager, MD, super admin). Still 9 roles (no Field Officer role; owner may ask for one).
- Migration `20261210130000_depot_vgm_reports.sql`: `record_depot_container()`, `container_vgm` (draft by field officers; submit/verify needs documents.manage), `shipment_documentation` (SI / draft B/L / final B/L dates), `shipment_financials()` (finance.view), `season_report()` (reports.operational.view). pgTAP `130_depot_vgm_reports.test.sql` (66).
- Pages: `/depot` (phone-first), `/finance` (now "Expenses"), `/reports` (live shipments + season report), case tabs `?tab=paperwork` ("VGM & B/L") and `?tab=expenses` (finance roles), "Report (PDF)" → `GET /api/shipments/[id]/report` (`?finance=0` omits money). Shared `src/components/forms/action-form.tsx`.
- The `[module]` placeholder route is gone (every module is built); the shell test now checks real pages.
- E2E `tests/e2e/field-reports.spec.ts`. No local node_modules in the cloud workspace: TS/lint/Vitest/Playwright run in CI only; SQL runs locally via `/tmp/pglocal/run.sh`.

## 4o. Depot multi-entry, client containers & documents (2026-12-10)

- Depot Entry "+ Add another container" (PR #26, merged and live): container lines (number, size, seal); `recordDepotContainersAction` + `parseDepotBatch` (per-line errors `containerNumber.N`, duplicates, max 20); calls the idempotent `record_depot_container` per line.
- Clients see containers and shared shipment documents (ADR 0019): migration `20261210140000_portal_shipment_files.sql` (`shipment_documents.client_visible` default true, tick box on upload + Share/Hide toggle on the case file; `portal_get_shipment`, `portal_shipment_containers`, `portal_shipment_documents`, `portal_get_document`, Storage read policy for registered document files only); pgTAP `140_portal_shipment_files.test.sql` (26). Page `/portal/shipments/[id]`; container list PDF `src/features/shipments/container-list.ts` (+ server-only `container-list-data.ts`) at `/api/shipments/[id]/containers` (staff) and `/api/portal/shipments/[id]/containers`; portal downloads `/api/portal/documents/[id]`. E2E `portal-shipment-files.spec.ts`.
- VGM screens hidden: `VGM_ENABLED = false` in `src/features/paperwork/constants.ts` (case tab "B/L & SI"); DB and tests unchanged.

## 4p. Invitation emails (2026-12-10)

ADR 0020. `src/lib/email/resend.ts` (server-only; Resend HTTP API; `RESEND_API_KEY` secret entered by the owner in Vercel, `EMAIL_FROM` on `mail.mramigroupe.com`; not configured → link-only fallback). Template `src/features/accounts/invitation-email.ts` (escaped, unit-tested). `createAndSendInvitation` in `src/features/accounts/actions.ts` backs `inviteStaffAction`, `inviteClientAction` and `resendInvitationAction` ("Send again" on pending invitations, only when email is configured). Audit `app.invitation_emailed` / `app.invitation_email_failed`. No migration.

## 4r. Email alerts (2026-12-11)

ADR 0022. Migration `20261211110000_email_alerts.sql`: `profiles.email_alerts`, `app.alert_tokens` (SHA-256 of `CRON_SECRET`, set per environment), queue `alert_events` (triggers on `booking_requests` and `shipment_containers` inserts), token-gated `claim_alerts()` and `daily_alert_digest()`; pgTAP `160_email_alerts.test.sql`. `src/features/alerts/` (emails, dispatch, profile switch), `GET /api/cron/alerts` (Vercel Cron 06:30 UTC via `vercel.json`, 401 without the bearer secret). Immediate sends via `after(() => dispatchQueuedAlerts())` in the portal booking and depot actions.
## 4q. Supplier bills and payments (2026-12-10)

ADR 0021. Migration `20261211100000_supplier_bills.sql` (`supplier_payments.submission_id`, `supplier_open_bills`, `supplier_balances`, finance.view; balance from AP ledger lines, applied to the newest bills); pgTAP `150_supplier_bills.test.sql` (18). `src/features/suppliers/`, pages `/suppliers` and `/suppliers/[id]` (pay, record a bill via `ExpenseForm fixedSupplier`, bills, payments with reversal, edit/inactive). Nav module `suppliers` (finance.view). E2E `tests/e2e/suppliers.spec.ts`.

## 4m. Google sign-in (approved; merged PR #18 and live on staging 2026-12-10)

Design: `docs/adr/0017-google-sign-in.md`. Owner: "build google sign in options" (2026-12-10). No migration.
- `googleSignInAction` (`src/features/auth/actions.ts`) → `signInWithOAuth({ provider: "google" })` (PKCE, `prompt=select_account`) → `/auth/callback` (now also handles `?error=` → `/login?error=oauth_failed`, audits `auth.login_google`). Helpers in `src/lib/auth/oauth.ts` (`oauthCallbackUrl`, `LOGIN_ERRORS`, `isGoogleSignInEnabled`); `auditAuthEvent` moved to `src/features/auth/audit.ts`.
- Button component `src/features/auth/components/google-sign-in.tsx` on `/login` and `/signup` (keeps `next`, so invitation links work). Hidden unless server env `AUTH_GOOGLE_ENABLED=true` (CI sets it; E2E intercepts `/auth/v1/authorize`, never calls Google).
- Owner set-up needed: Google Cloud OAuth client (redirect `https://<ref>.supabase.co/auth/v1/callback`), Supabase Auth → Providers → Google (client ID + secret entered by the owner), then `AUTH_GOOGLE_ENABLED=true` in Vercel. Done 2026-12-10: owner created the Google OAuth client and enabled Google in staging Supabase; `AUTH_GOOGLE_ENABLED=true` set in Vercel (production + preview).

## 4n. Installable web app (approved; merged PR #20 and live on staging 2026-12-10)

Design: `docs/adr/0018-installable-app.md`. Owner: "let's make it installable web app" (2026-12-10). No migration.
- Manifest `src/components/pwa/manifest.ts` served by `src/app/manifest.webmanifest/route.ts` (standalone, start `/`), icons `public/icons/*` (192/512/maskable/svg + apple-touch-icon), `appleWebApp` metadata in the root layout.
- `public/sw.js`: offline page only (`public/offline.html`), never caches app pages or data; registered in production by `src/components/pwa/service-worker.tsx`. Proxy matcher skips `manifest.webmanifest|sw.js|offline.html`.
- Install help `src/components/pwa/install-app.tsx` (+ pure `install-steps.ts`, unit-tested): My profile `#install`, user menu "Install the app", client portal footer.
- Playwright `serviceWorkers: "block"` (keeps `page.route()` interception working). E2E `tests/e2e/installable-app.spec.ts`.
- Install fix (2026-12-10, see ADR 0018 follow-up): the root layout links the manifest itself with `crossOrigin="use-credentials"` (it needs cookies behind Vercel Authentication; Next's `app/manifest.ts` link can't carry that attribute) and an inline head script (`src/components/pwa/install-prompt.ts`) that keeps Chrome's one-time `beforeinstallprompt` offer for `InstallApp`.

## 4k. Phase 6 — Self-service companies (approved; merged PR #13 and live on staging 2026-12-09)

Design: `docs/adr/0012-phase-6-self-service-companies.md`. Owner decisions 2026-12-09: commercialise; new companies need the owner's approval; invitations by shareable link (email later); billing later. Migration `20261210100000_self_service_companies.sql` (company status gating in the core helpers, `platform_admins`, `create_my_company`, `company_invitations` + `create/get/accept/revoke_invitation`, `client_portal_accounts`, `platform_companies`, `platform_set_company_status`); pgTAP `100_self_service.test.sql` (84). `src/features/accounts/`, pages `/signup`, `/onboarding`, `/invite/[token]`, `/platform`, team management on `/admin`, portal access on `/clients/[id]`. E2E `tests/e2e/self-service.spec.ts` (USERS.platform is seeded as a platform admin). Local Auth: `enable_signup = true`, confirmations off (auto-confirm). Local PG harness stub needs `auth.users.email_confirmed_at`. Staging: migration applied (fingerprint matches), owner account `quabena.walter@gmail.com` is the only platform admin, hosted sign-ups enabled by the owner; the staging site is still behind Vercel Authentication, so outside companies cannot reach it until a production site exists.

## 5. Useful Commands

```bash
npm run db:start        # Start local Supabase (API :54321, Mailpit :54324)
npm run db:reset        # Reapply all migrations cleanly
npm run db:test         # Run pgTAP security & schema tests (663 incl. finance, tax, payments, portal, dashboard and booking requests)
npm run db:types        # Regenerate src/types/database.ts from local DB
node scripts/gen-rbac-sql.mjs  # Sync RBAC SQL migration from src/lib/auth/rbac-catalogue.ts
npm run typecheck       # tsc --noEmit
npm run lint            # ESLint
npm test                # Vitest unit tests
npm run test:e2e        # Playwright E2E tests (port 3100)
npm run check           # Combined typecheck + lint + test
```
