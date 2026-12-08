# CargoFlow Ghana — Initial Architecture Proposal

## 1. Workspace inspection findings

| Item | Finding |
|---|---|
| Repo | `annaniwalter6-bot/stageready`, branch `main`, 1 commit ("Initial commit from Create Next App"), clean tree |
| App | Untouched `create-next-app` scaffold — App Router, `src/` dir, `@/*` alias |
| Versions installed | Next **15.5.6**, React **19.1.0**, Tailwind **v4**, ESLint 9 (FlatCompat), TS 5 |
| TS | `strict: true` already enabled ✅ |
| Package manager | npm (`package-lock.json`) |
| Missing | Supabase, shadcn/ui, tests, env handling, any domain code |
| Toolchain on VM | Node 22.23, npm 12, Docker ✅ (enables a local Supabase stack via the Supabase CLI) |

**Conclusion:** there are no working features to preserve, so this is effectively a greenfield project. Upgrading now costs almost nothing.

### Latest stable versions I checked (npm registry, today)

| Package | Latest | Compatibility notes |
|---|---|---|
| `next` / `eslint-config-next` | 16.5.0 | peer: React ^19, Node ≥20.9 ✅; eslint-config-next needs TS `<6.1` |
| `react` / `react-dom` | 19.3.1 | ✅ |
| `tailwindcss` | 4.3.5 | shadcn CLI 4.x targets Tailwind v4 ✅ |
| `shadcn` (CLI) | 4.24.1 | React 19 + TW4 ✅ |
| `@supabase/supabase-js` | 2.120.0 | — |
| `@supabase/ssr` | 0.12.7 | peer: supabase-js ^2.114 ✅ |
| `zod` | 4.6.7 | — |
| `recharts` | 3.11.3 | React 19 ✅ |
| `vitest` | 5.1.2 | with `@vitejs/plugin-react` 6.3.1 |
| `@playwright/test` | 1.65.2 | Next peer accepts ^1.51 ✅ |
| `supabase` (CLI) | 3.5.0 | dev dependency, runs local Postgres/Auth/Storage in Docker |

> [!IMPORTANT]
> **Recommendation: upgrade to Next 16.5 now** (before any code exists). Next 16 changes conventions (e.g. `middleware.ts` → `proxy.ts`, `next lint` removed, async request APIs only); adopting them on day one avoids a painful migration later. I'll re-verify `npm install` produces no peer conflicts before committing.

---

## 2. High-level architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React Server + Client Components<br/>(shadcn/ui, Recharts)"]
  end
  subgraph Vercel["Next.js 16 on Vercel"]
    Proxy["proxy.ts<br/>session refresh + route guard"]
    SA["Server Actions / Route Handlers<br/>zod validation, authz checks"]
    DAL["Data Access Layer<br/>(server-only modules)"]
  end
  subgraph Supabase
    Auth["Supabase Auth"]
    PG["PostgreSQL<br/>RLS on every tenant table<br/>RPC functions for financial txns<br/>audit triggers"]
    ST["Storage<br/>private buckets, path-scoped RLS"]
  end
  UI --> Proxy --> SA --> DAL
  DAL -->|"user JWT (anon key)"| PG
  DAL --> ST
  SA -->|"service role, server only:<br/>invites, admin tasks"| Auth
```

**Principles**

- **Defence in depth:** UI hides what a role can't use → server action checks permission → **Postgres RLS is the final authority**. Even a bug in the app layer cannot leak another tenant's data.
- **Queries run as the user** (anon key + user JWT) so RLS applies. The **service-role key** is used only in a handful of `server-only` modules (user invitations, platform admin), never imported by client code — enforced with the `server-only` package and an ESLint restriction.
- **Financial writes are Postgres functions** (`rpc`) executing in a single transaction (e.g. "issue invoice" = lock → allocate number → snapshot totals → post ledger entries → audit).
- **All inputs validated with zod** on the server; the same schemas drive client forms (react-hook-form).

---

## 3. Multi-tenancy model

**Shared database, shared schema, `company_id` on every tenant-owned row**, enforced by RLS.

```mermaid
erDiagram
  companies ||--o{ company_members : has
  auth_users ||--o{ company_members : "belongs to"
  companies ||--o{ clients : owns
  clients ||--o{ client_contacts : has
  client_contacts }o--|| auth_users : "portal login (optional)"
  companies ||--o{ shipments : owns
  clients ||--o{ shipments : "consignee/shipper"
  shipments ||--o{ containers : contains
  shipments ||--o{ shipment_documents : has
  shipments ||--o{ charges : incurs
  companies ||--o{ audit_logs : records
```

- `companies` — tenant record (name, TIN, base currency `GHS`, settings).
- `company_members(company_id, user_id, role, status)` — staff membership; one user can belong to multiple companies (future-proof).
- `client_contacts.user_id` — links a portal login to exactly one client of one company.
- **RLS helpers** (SQL, `security definer`, `stable`): `app.is_member(company_id)`, `app.has_role(company_id, roles[])`, `app.can_access_finance(company_id)`, `app.portal_client_ids()`.
- Every tenant table gets a standard policy set generated from these helpers; **automated RLS tests** prove cross-tenant isolation (Company A user cannot read/write Company B rows; client X cannot see client Y).
- Active company is chosen per session (cookie) but **always re-validated against `company_members`** server-side and in RLS — never trusted from the client.

---

## 4. Roles & permissions (proposed)

| Capability | Admin | Managing Director | Accountant | Ops Manager | Ops / Docs Officer | Client |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Shipments, bookings, containers (CRUD) | ✅ | ✅ | view | ✅ | ✅ | own, read-only |
| Documents | ✅ | ✅ | view | ✅ | ✅ | own, flagged "client-visible" only |
| Tasks | ✅ | ✅ | own | ✅ | own | — |
| Expenses / receipts / ledger | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Draft invoices | ✅ | ✅ | ✅ | request only | ❌ | ❌ |
| Approve / issue invoices | ✅ | ✅ | ❌ ¹ | ❌ | ❌ | ❌ |
| Profitability reports | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Users, roles, company settings | ✅ | view | ❌ | ❌ | ❌ | ❌ |
| Audit log | ✅ | ✅ | finance entries | ❌ | ❌ | ❌ |
| View issued invoices | ✅ | ✅ | ✅ | ❌ | ❌ | own |

¹ Separation of duties: the person who drafts an invoice should not approve it. **Needs your confirmation** — see questions below.

Permissions are defined once in code (`permissions.ts`, role → capability map) **and mirrored in SQL helpers**; a test asserts they stay in sync.

---

## 5. Finance & invoicing design

- **Money:** `numeric(18,2)` amounts, `char(3)` currency, `numeric(18,6)` exchange rate to GHS captured at transaction time. In TypeScript, money is handled as strings/`decimal.js` — never JS floats.
- **Charge classification** (core to your rules):
  - `revenue` — forwarding/agency/handling fees → counted as revenue.
  - `disbursement` — duties, port/terminal, shipping-line, haulage paid **on behalf of** the client → recorded as a **recoverable receivable, not revenue**.
  - `cost` — the company's own expenses against a shipment.
- **Separate records:** `shipment_expenses` (money out) and `client_receipts` (money in) are distinct tables, both posting to a **double-entry ledger** (`ledger_accounts`, `journal_entries`, `journal_lines`, with a DB constraint that debits = credits). Profitability = revenue − costs; disbursements net to zero.
- **Invoice lifecycle** (enforced by DB triggers, not only UI):

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> pending_approval: submit
  pending_approval --> draft: reject (reason required)
  pending_approval --> approved: approve
  approved --> issued: issue (number allocated, totals snapshotted)
  issued --> partially_paid: receipt
  partially_paid --> paid: receipt
  issued --> paid: receipt
  issued --> voided: void via credit note (reason required)
  partially_paid --> voided: void via credit note
```

- Once `issued`: an `UPDATE`/`DELETE` trigger rejects changes to financial fields; corrections happen only through **credit notes / voids**, each audited.
- **Gap-free invoice numbers** per company/year allocated inside the issuing transaction (`INV-2026-000123`).
- **Ghana taxes** (VAT and levies such as NHIL/GETFund) are stored as **configurable, date-effective tax rules** — not hard-coded — because rates have changed recently. Rates must be confirmed by your accountant.

---

## 6. Audit trail

- `audit_logs` (append-only: RLS allows insert via trigger/function only; no update/delete for anyone, including admins via the app).
- Generic Postgres trigger captures `actor`, `company_id`, `table`, `row id`, `action`, `before/after` JSON diff, timestamp on sensitive tables (finance, invoices, roles, shipments status).
- Application-level events (login, export of reports, document download, approval decisions) logged via a single `logAudit()` server helper.

---

## 7. Ghana-specific compliance & external integrations

Initially **tracked manually inside CargoFlow** (checklists, statuses, reference numbers, due dates, documents):
- GRA Customs via **ICUMS** declarations (declaration no., classification/valuation status, duty assessed/paid, release).
- **GPHA** (Tema / Takoradi) port & terminal charges, demurrage/rent free-day countdowns.
- Ghana Shippers' Authority, FDA / GSA permits where applicable, Bill of Lading / D/O tracking.

> [!WARNING]
> I will **not** claim any live integration (ICUMS, GPHA, shipping lines, AIS vessel tracking, SMS/email gateways, Mobile Money) works until it is tested against an authorised source with real credentials. These are designed as pluggable "provider" interfaces with a manual provider by default.

---

## 8. Folder structure

```
.
├── supabase/
│   ├── config.toml
│   ├── migrations/            # timestamped SQL migrations (source of truth)
│   ├── seed.sql               # dev-only seed (clearly separated, never used in prod)
│   └── tests/                 # pgTAP RLS / trigger tests
├── src/
│   ├── app/
│   │   ├── (auth)/            # login, invite acceptance, reset password
│   │   ├── (app)/             # staff app shell (sidebar layout)
│   │   │   ├── dashboard/
│   │   │   ├── shipments/  clients/  vessels/  containers/
│   │   │   ├── documents/  tasks/  finance/  invoices/
│   │   │   ├── compliance/  reports/  admin/
│   │   ├── (portal)/portal/   # client portal (separate, minimal layout)
│   │   └── api/               # route handlers (webhooks, file downloads)
│   ├── components/
│   │   ├── ui/                # shadcn primitives (generated)
│   │   ├── layout/            # sidebar, topbar, page header
│   │   └── data/              # DataTable, KpiCard, StatusBadge, charts
│   ├── features/              # one folder per domain module
│   │   └── shipments/
│   │       ├── actions.ts     # server actions ("use server")
│   │       ├── queries.ts     # server-only reads
│   │       ├── schemas.ts     # zod
│   │       ├── components/
│   │       └── *.test.ts
│   ├── lib/
│   │   ├── supabase/          # server.ts, client.ts, admin.ts (server-only)
│   │   ├── auth/              # session, getCurrentMember(), permissions.ts
│   │   ├── money/             # decimal helpers, currency formatting
│   │   ├── audit/
│   │   └── env.ts             # zod-validated env (server vs public split)
│   ├── types/database.ts      # generated by `supabase gen types`
│   └── proxy.ts
├── tests/e2e/                 # Playwright
└── docs/                      # setup, env vars, deployment, ADRs
```

---

## 9. Design system

- **Palette:** navy sidebar/chrome (`#0B1B33` → `#13294B`), content surfaces white / `slate-50`, restrained accent blue (`#2563EB` family), semantic status colours (success, warning, danger, info) muted for tables.
- **Typography:** Inter (UI) + JetBrains Mono / tabular numerals for container numbers, B/L numbers and money columns.
- **Components:** collapsible sidebar (icon rail on tablet, sheet drawer on mobile), compact `DataTable` (TanStack Table: sort, filter, column visibility, pagination — server-side), `KpiCard`, `StatusBadge`, consistent `PageHeader`, empty/loading/error states.
- All built as shadcn/ui components themed through CSS variables, so a tenant could later get its own logo/accent.

---

## 10. Testing & quality gates

| Layer | Tool | Examples |
|---|---|---|
| Unit | Vitest | money maths, invoice totals, state machine, permission map, zod schemas |
| Database | pgTAP via `supabase test db` | RLS isolation per role/tenant, immutable issued invoices, balanced journals |
| E2E | Playwright | login, role-based navigation, create shipment, invoice approval flow |
| Static | `tsc --noEmit`, ESLint | run after every implementation |
| CI | GitHub Actions | typecheck + lint + unit + db tests on every PR |

---

## 11. Phased roadmap

| Phase | Scope | Exit criteria |
|---|---|---|
| **0. Foundation** | Upgrade deps, shadcn/ui, design tokens, app shell (collapsible sidebar, responsive), env validation, Supabase local stack + client helpers, Vitest/Playwright/pgTAP harness, CI, docs | Builds, lints, typechecks; empty shell renders; test harness green |
| **1. Tenancy, Auth, RBAC, Audit** | companies, members, roles, RLS helpers, login/invite/reset, admin user management, audit infrastructure | RLS isolation tests pass; role-based route guarding works |
| **2. Clients & Shipments** | clients/contacts, bookings, import & export shipments, containers, status timeline | CRUD with validation, audit, RLS tests |
| **3. Vessels, Documents, Tasks** | vessel schedules (manual), Storage-backed documents, staff task assignment | File access restricted by tenant/role |
| **4. Finance core** | ledger accounts, expenses, receipts, disbursements, transactional RPCs | Ledger always balanced; ops staff denied by RLS |
| **5. Invoicing** | drafting, approval workflow, issuance, credit notes, PDF generation | Issued invoices immutable at DB level |
| **6. Ghana compliance** | ICUMS/GPHA/permit tracking, demurrage alerts | Checklists per shipment type |
| **7. Client portal** | client login, own shipments & issued invoices only | RLS tests for client scope |
| **8. Dashboard & reports** | KPIs, Recharts, daily → yearly & seasonal reports, CSV/PDF export | Figures reconcile with ledger |
| **9. Notifications & hardening** | in-app + email notifications, admin settings, security review, Vercel production deploy | Production checklist complete |

---

## 12. Phase 0 — what I will do once you approve

1. Upgrade to Next 16.5 / React 19.3 / latest Tailwind 4, migrate ESLint to native flat config; verify zero peer conflicts.
2. Initialise shadcn/ui; build navy/blue theme tokens, typography, and the app shell (collapsible sidebar, top bar, mobile drawer) with placeholder **navigation only** — no fake data.
3. Add `src/lib/env.ts` (zod), `.env.example`, Supabase server/browser/admin clients, `proxy.ts` session refresh.
4. `supabase init` + local stack via Docker; an initial migration containing only extensions + `app` schema scaffolding.
5. Vitest, Playwright and pgTAP set up with smoke tests; npm scripts `typecheck`, `test`, `test:e2e`, `db:test`, `db:types`.
6. GitHub Actions CI; README + `docs/setup.md`, `docs/environment.md`, `docs/deployment.md`.
7. Run typecheck, lint, tests and production build; report results.

### Credentials needed (not for Phase 0 — local Docker is enough)
- **Phase 1+ (hosted):** a Supabase project (URL, anon/publishable key, service-role key — entered via secure credential prompt, never in chat).
- **Deployment:** Vercel project linked to this GitHub repo.
- **Later:** email provider (e.g. Resend/SMTP), any ICUMS / vessel-tracking API access you are authorised to use.
