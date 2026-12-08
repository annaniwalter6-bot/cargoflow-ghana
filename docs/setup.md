# Local setup

## Prerequisites
- Node.js 22+ and npm
- Docker (runs the local Supabase stack)

## Steps
```bash
npm install
npm run db:start          # starts local Postgres/Auth/Storage via Docker, applies migrations
npx supabase status -o env
cp .env.example .env.local  # then fill values as described in docs/environment.md
BOOTSTRAP_ADMIN_PASSWORD='Choose-a-strong-1' node scripts/create-company.mjs \
  --company "Local Freight Ltd" --email admin@example.com --name "Local Admin"
npm run dev               # http://localhost:3000 — sign in with the account above
```

Local emails (password reset) are captured by Mailpit at http://127.0.0.1:54324.
After editing `supabase/config.jsonc`, restart the stack (`npm run db:stop && npm run db:start`) so Auth picks up the change.

## Scripts
| Script | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint (flat config) |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright (builds and serves the app on :3100; needs the local stack running, `SUPABASE_SECRET_KEY` and `NEXT_PUBLIC_APP_URL=http://localhost:3100` in `.env.local`; run `npx playwright install` once) |
| `npm run db:start` / `db:stop` | Local Supabase |
| `npm run db:reset` | Re-apply all migrations from scratch |
| `npm run db:test` | pgTAP tests in `supabase/tests` |
| `npm run db:types` | Regenerate `src/types/database.ts` |
| `npm run check` | typecheck + lint + unit tests |

## Database changes
All schema changes are SQL migrations in `supabase/migrations/` (create with `npx supabase migration new <name>`). Never edit the database by hand. After a migration, run `db:reset`, `db:test` and `db:types`.

## Conventions
- Currencies: **GHS** (base) and **USD** only. Money is a decimal string / `numeric(18,2)`; use `src/lib/money`.
- Business logic and authorization live on the server and in PostgreSQL (RLS), never only in the UI.

## E2E test data
The Playwright `setup` project seeds two companies prefixed **"E2E "** and users on `@e2e.cargoflow.test` using the service-role key, deleting any previous E2E data first. It refuses to run against a non-local Supabase URL. Signed-in browser states are written to `tests/e2e/.auth/` (git-ignored).
