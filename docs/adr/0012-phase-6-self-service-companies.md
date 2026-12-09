# ADR 0012 — Phase 6: self-service companies

Status: proposed (2026-12-09)

## Context

The owner decided to commercialise CargoFlow: other freight forwarders should be able to create their own company and add
their own staff and clients, with every existing rule kept. Owner choices (2026-12-09):

- new companies must be **approved by the owner** before they can be used;
- staff and client invitations are **shareable links** now (email delivery later);
- billing comes later — free for now.

## Decision

**Company status.** `companies.status` is `pending | active | suspended` (existing rows default to `active`).
`app.is_company_member`, `app.has_permission`, `app.portal_client_ids` and `app.is_portal_user_of_company` now also
require an active company, so every RLS policy and RPC built on them closes automatically for pending and suspended
companies — no per-table changes. Company admins keep a column-level `UPDATE` grant on profile fields only; a trigger
rejects status changes outside the platform RPC.

**Platform administrators.** `platform_admins(user_id)` (no app access; seeded by the database owner) and
`app.is_platform_admin()`. `platform_companies()` and `platform_set_company_status()` (suspend needs a reason; both
audited) back the `/platform` console. Platform admins do **not** gain access to any company's data.

**Sign-up.** `/signup` uses Supabase Auth sign-up (email confirmation required on hosted projects); `/onboarding` calls
`create_my_company()`, which requires a confirmed email, allows one company per account, and creates the company as
`pending` with the caller as Super Administrator. The self-membership guard allows this insert only inside the RPC
(`app.membership_rpc` flag; RLS still applies to direct inserts). `/no-access` explains pending / suspended states via
`my_workspace_status()`.

**Invitations.** `company_invitations` (kind `staff` with a role, or `client` with a client). `create_invitation()`
returns a random 64-hex token once; only its SHA-256 is stored. Links expire after 7 days, are single-use, and a re-invite
of the same email revokes the older link. `get_invitation()` (anon-callable, needs the secret token) shows what a link is
for; `accept_invitation()` requires a signed-in, confirmed account whose email matches the invitation and keeps staff and
portal accounts separate (one company per account). Staff invitations need `members.manage`; client portal invitations
need `clients.portal_manage`.

**Screens.** `/signup`, `/onboarding`, `/invite/[token]`, `/no-access` (pending / suspended / finish set-up),
`/admin` (invite staff, pending invitations, change role, suspend / restore), client page "Client portal access"
(portal accounts, invite, suspend), `/platform` (platform admins only; link in the user menu).

## Consequences

- Hosted projects need "Allow new users to sign up" enabled in Supabase Auth, and the Vercel URL in the Auth redirect
  allow-list for confirmation links.
- Not yet: email delivery of invitations, billing/plans, per-company inbound email for MPS/carrier imports, more than one
  company per account.
