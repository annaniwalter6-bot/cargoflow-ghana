# ADR 0002 — Phase 1: tenancy, authentication, RBAC and audit

**Status:** Proposed — pending owner verification of Phase 1.

## Decisions

- **Identity.** Supabase Auth with email + password. Public sign-up is disabled; accounts are created by an administrator (first one via `scripts/create-company.mjs`). Password policy: ≥10 characters with lower, upper and a digit, enforced by Auth and mirrored in zod.
- **Who the caller is.** `getAuthContext()` resolves one of `anonymous | no_access | staff | client` per request using `auth.getUser()` (verified by the Auth server) and RLS-scoped queries. Deactivated profiles and users without an active membership/portal link get `no_access`.
- **Staff vs client isolation.** A user is either a staff member (`company_members`) or a portal user (`client_portal_users`), never both (database triggers). The staff shell `(app)` and the portal `(portal)/portal` have separate layouts and guards; each redirects the other kind of user away.
- **Authorization layers.** (1) Navigation hides modules via `MODULE_PERMISSIONS`; (2) every page calls `requireStaff()` / `checkPermission()` itself — layouts are not relied on, because App Router layouts and pages render independently — and renders `AccessDenied`; (3) server actions re-check permissions; (4) PostgreSQL RLS is the final authority.
- **RBAC catalogue.** `src/lib/auth/rbac-catalogue.ts` is the single source; `scripts/gen-rbac-sql.mjs` generates the seed migration and a unit test fails if they drift. Financial permissions can only be held by `super_admin`, `managing_director` and `accountant` (TS + DB trigger). `invoices.approve` only for `super_admin` and `managing_director`.
- **System Administration visibility.** Requires `members.view` or `settings.view`. `company.view` (held by every staff role) does not unlock it.
- **Tenant fields are never client input.** `company_id` and `created_by` are derived from the auth context on the server; RLS re-validates them.
- **Search input.** List search terms are stripped of PostgREST filter and LIKE metacharacters before use; sort keys and statuses are whitelisted.
- **Open-redirect protection.** `next` parameters accept only same-site relative paths (`sanitizeNext`).
- **Password-reset links.** Built from `NEXT_PUBLIC_APP_URL` in production (never the `Host` header). Resetting or changing a password signs out the user's other sessions; changing it requires the current password.
- **Audit.** Row changes on tenant tables are captured by triggers into append-only `audit_logs`; application events (login, logout, password reset/change, profile update) use the `log_audit_event` RPC, whose actor is always the caller.
- **No fabricated data.** KPIs without a real source render "Awaiting operational data"; the only live KPI in Phase 1 is the count of active clients.

## Consequences

- Inviting staff, editing roles, editing/archiving clients and granting portal access from the UI are not in Phase 1 (read-only admin; client create only).
- Multi-company switching for one user is deferred; the first active membership is used.
