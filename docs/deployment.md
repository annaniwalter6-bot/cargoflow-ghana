# Deployment (Vercel + Supabase)

Phase 0 has not been deployed. These are the intended steps; they have not yet been exercised against real accounts.

1. **Supabase project** — create a hosted project (choose a region close to Ghana users, e.g. `eu-west`/`eu-central`). Note the URL, publishable key and secret key.
2. **Apply migrations** — `npx supabase link --project-ref <ref>` then `npx supabase db push`. Review the diff first; never push untested migrations.
3. **Vercel** — import the GitHub repository. Framework preset: Next.js.
4. **Environment variables** (Production + Preview, see `docs/environment.md`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`, `SUPABASE_SECRET_KEY` (mark sensitive).
5. **Auth URLs** — in Supabase Auth settings set Site URL and redirect URLs to the Vercel domain (from Phase 1).
6. Use a **separate Supabase project for Preview/staging**; never point previews at production data.
