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
npm run dev               # http://localhost:3000
```

## Scripts
| Script | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint (flat config) |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright (builds and serves the app; run `npx playwright install` once) |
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
