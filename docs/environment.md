# Environment variables

| Variable | Scope | Required | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public (browser) | Yes | Supabase project API URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public (browser) | Yes | Supabase publishable (anon-level) key. Safe to expose; all access is governed by Row Level Security. |
| `NEXT_PUBLIC_APP_URL` | Public | **Yes in production** | Canonical app URL (e.g. `https://app.example.com`). Used to build password-reset links. In production it is never inferred from the request `Host` header (that would allow reset-link poisoning), so password reset is disabled until it is set. Locally it falls back to the request host. E2E uses `http://localhost:3100`. The URL must also be listed in Supabase Auth → URL configuration (redirect URLs). |
| `AUTH_GOOGLE_ENABLED` | Server only | No (default off) | Set to `true` to show "Sign in with Google" on the sign-in and sign-up pages. Turn it on only after Google is enabled in Supabase Auth → Sign In / Providers → Google (Google Cloud OAuth client ID and secret, entered in the Supabase dashboard, never in this repo). Not a secret. CI sets it for the E2E run, which never contacts Google. |
| `SUPABASE_SECRET_KEY` | **Server only** | Required from Phase 1 | Supabase secret (service-role level) key. **Bypasses RLS.** Used only by `src/lib/supabase/admin.ts`, `scripts/create-company.mjs` and E2E seeding. |
| `RESEND_API_KEY` | **Server only, secret** | No (email off without it) | Resend sending key (starts with `re_`) for invitation emails. Entered by the owner in Vercel as a Sensitive variable; never committed, logged or shown. Without it (or `EMAIL_FROM`) invitations show a link to copy instead. |
| `EMAIL_FROM` | Server only | With `RESEND_API_KEY` | Sender for app emails, on a domain verified in Resend, e.g. `CargoFlow <no-reply@mail.mramigroupe.com>`. Not a secret. |
| `CRON_SECRET` | **Server only, secret** | No (alerts off without it) | Long random value (≥ 32 characters). Vercel Cron sends it as `Authorization: Bearer …` to `/api/cron/alerts`, and the server uses it to claim alerts from the database, which stores only its SHA-256 in `app.alert_tokens` (set per environment, never in a migration). Generated for each environment; never committed. |

## Rules

- Never prefix a secret with `NEXT_PUBLIC_`. Anything with that prefix is shipped to every browser.
- `.env.local` is git-ignored. Only `.env.example` (no values) is committed.
- `src/lib/env/server.ts` and `src/lib/supabase/admin.ts` import `server-only`; importing them from a Client Component fails the build. ESLint additionally blocks importing them from `src/components/**`.
- Env shape is validated with zod (`src/lib/env/`). Missing/invalid values produce a descriptive error. In production the proxy fails closed (HTTP 503) if Supabase is not configured.

## Local development

Run `npx supabase status -o env` after `npm run db:start` and copy `API_URL` → `NEXT_PUBLIC_SUPABASE_URL`, `PUBLISHABLE_KEY` → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SECRET_KEY` → `SUPABASE_SECRET_KEY`. Local keys are well-known defaults and must never be used in production.
