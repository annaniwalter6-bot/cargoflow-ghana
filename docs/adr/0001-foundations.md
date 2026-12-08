# ADR 0001 — Foundational decisions (approved)

- **Stack:** Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript strict, Tailwind v4, shadcn/ui, Supabase, Vercel.
- **Tenancy:** shared schema, `company_id` on every tenant table, enforced by RLS. Initial deployment: one company.
- **Roles:** Administrator, Managing Director, Accountant, Operations Manager, Operations/Documentation Officer; Client (portal).
- **Invoices:** Accountant drafts; only Administrator or Managing Director approves/issues; the drafter may not approve their own invoice. Issued invoices are immutable (corrections via credit note/void).
- **Currencies:** GHS (base) and USD only. Exchange rate captured per transaction. (The owner wrote "GHC"; the ISO 4217 code is `GHS`.)
- **Finance separation:** shipment expenses and client receipts are separate records; recoverable disbursements are not forwarding revenue.
- **External integrations** (ICUMS, GPHA, vessel tracking, email/SMS): manual first; no integration is claimed to work until tested against an authorised source.
