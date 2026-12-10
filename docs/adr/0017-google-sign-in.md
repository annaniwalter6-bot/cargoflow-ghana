# ADR 0017 — Sign in with Google

Date: 2026-12-10 · Status: proposed (awaiting owner approval)

## Context

The owner asked for Google sign-in options ("build google sign in options", 2026-12-10). Staff, client portal users and new companies currently sign in with email and password only.

## Decision

1. **Supabase OAuth with PKCE.** `googleSignInAction` calls `supabase.auth.signInWithOAuth({ provider: "google" })` on the server.
   - Supabase keeps the PKCE code verifier in a cookie.
   - Google returns the user to `/auth/callback`, which exchanges the code for a session. This is the same route as password recovery.
   - The account picker is always shown (`prompt=select_account`), so people with several Google accounts choose the right one.
2. **Return path.** The path after sign-in (`next`) is sanitised before leaving for Google (`oauthCallbackUrl`), and again in the callback. Absolute URLs, `//host` and `/auth/*` fall back to:
   - `/dashboard` when signing in;
   - `/onboarding` when signing up.

   Invitation links keep working: the invitation page passes `next=/invite/<token>` to the sign-in and sign-up pages, and the Google button carries it.
3. **Who can use it.** Anyone who can use email sign-in: staff, client portal users and new companies.
   - Roles, company membership and portal access are unchanged; they still come only from memberships and invitations.
   - A new Google user with no company lands on "Finish setting up" (Phase 6). From there they can set up a company, which needs owner approval, or open an invitation.
   - Supabase links a Google identity to an existing account with the same verified email, so existing staff can switch to Google without a new account.
4. **Off until configured.** The button appears only when the server flag `AUTH_GOOGLE_ENABLED=true` is set, and the action re-checks it. This avoids a button that fails before Google is set up in Supabase.
5. **Errors.** If the user cancels at Google or Google refuses, they return to `/login?error=oauth_failed` with a plain message. Login error messages now live in `LOGIN_ERRORS`.
6. **Audit.** A successful Google sign-in is recorded as `auth.login_google` against the user's company (if any), like `auth.login`. `auditAuthEvent` moved to `src/features/auth/audit.ts` so the callback can use it.
7. **No database change.** Profiles are created by the existing `auth.users` trigger, which takes `full_name` from Google's profile.

## Owner set-up (outside the code)

1. **Google Cloud Console** → APIs & Services → Credentials → Create OAuth client ID (Web application).
   - Authorised redirect URI: `https://<supabase-ref>.supabase.co/auth/v1/callback`.
   - The OAuth consent screen needs the app name, support email and the domain `mramigroupe.com`.
2. **Supabase** → Authentication → Sign In / Providers → Google: enable it and paste the client ID and secret. They stay in Supabase, never in the repository.
3. **Vercel:** set `AUTH_GOOGLE_ENABLED=true`, then redeploy.

## Tests

- **Unit (`src/lib/auth/oauth.test.ts`):** callback URL building, unsafe `next` values, the flag, and the error messages.
- **E2E (`tests/e2e/google-sign-in.spec.ts`, CI flag on):** the request to Supabase's `/authorize` endpoint is intercepted, so Google is never contacted. The tests check:
  - the provider and the S256 PKCE challenge;
  - the return path on sign-in, on sign-up and for invitations;
  - that unsafe `next` values are replaced;
  - the message shown when the user cancels.
