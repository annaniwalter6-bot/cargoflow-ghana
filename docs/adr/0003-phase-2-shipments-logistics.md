# ADR 0003 — Phase 2: clients, shipments and logistics

**Status:** Proposed — pending owner verification of Phase 2.
**Requirements:** `docs/phase-2-requirements.md` (owner prompt). **Plan:** `docs/phase-2-plan.md`.

## Decisions

- **References** `CFG-IMP-YYYY-NNNNN` / `CFG-EXP-YYYY-NNNNN`, gap-free per company, direction and Ghana calendar year. A `SECURITY DEFINER` trigger allocates them from a row-locked counter inside the inserting transaction, so concurrent bookings serialise and a rolled-back insert does not consume a number. Clients can never choose or change a reference.
- **Operational status** Booked → In progress ⇄ On hold → Completed, or Cancelled; Completed and Cancelled are final. Status changes only through `public.change_shipment_status()` (column grants block direct updates); On hold and Cancelled need a note; Completed needs every *required* milestone completed. Every change is written to an append-only history.
- **Configurable milestone workflows.** Per-company import and export templates (seeded with Ghana-specific defaults) are copied onto each new shipment. Templates are *required* or *optional*; optional milestones can be marked not applicable. Managers with `workflows.manage` edit templates; templates are deactivated, never deleted, so existing shipments keep their milestones. Shipment managers can add ad-hoc milestones. Each milestone has status, responsible person, due date, start/completion timestamps, notes, supporting documents and an append-only completion history. The responsible person may progress their own milestone without broader rights.
- **Direction-scoped rights** (`shipments.manage_import` / `shipments.manage_export`), enforced in RLS, RPCs and server actions.
- **Containers** are company master records (ISO 6346 check digit validated in TypeScript and PostgreSQL) linked to shipments with seal number and free days. Movements are append-only; a wrong entry is voided with a reason. Demurrage and detention are computed in the `shipment_container_tracking` view (security invoker) as days and deadline states only — no charges in Phase 2:
  - Import: demurrage discharge → gate-out; detention gate-out → empty return.
  - Export: detention empty collected → gate-in; demurrage gate-in → loaded.
  - Free time counts the start day as day 1 (expires end of start date + free days − 1, Africa/Accra). Alerts: due soon (≤ 3 days) and overdue.
- **Vessel schedules** with IMO validation and an append-only field-level change history. Manual entry and CSV import (all-or-nothing upsert on vessel + voyage + port, via `import_vessel_schedules`, RLS-scoped). Linking a shipment copies vessel/voyage. **Excel import is deferred** (owner decision; package installs unavailable in the build environment) — users save as CSV.
- **Provider adapters** (`src/features/vessels/providers`): Manual and CSV available; MPS Ghana and ICUMS declared as *not configured* and throw if called. No URLs, endpoints or scraping exist in the code; enabling them requires authorised access and official documentation.
- **Credit terms are financial data**, stored in `client_credit_terms` and readable/writable only with `finance.view` / `finance.manage`. Operational roles never receive them (tested at DB and UI level).
- **Documents** live in the private Storage bucket `shipment-documents` under `company/shipment/…`; Storage RLS checks the path's company and shipment and the caller's `documents.*` permission. Files upload directly from the browser; the server then registers metadata (path re-validated). Downloads use 60-second signed URLs and are audited.
- **Tasks**: created/assigned by `tasks.manage`; assignees progress or complete their own tasks (DB-enforced); overdue = past deadline and not done.
- **Client portal** reads shipments only through `public.portal_list_shipments()`, which returns client-safe columns (no internal notes, assignees or staff data).
- **Dashboard and alerts** are computed from live records (RLS-scoped). Metrics a role may not see are not shown; finance KPIs remain "awaiting operational data".

## Consequences

- No invoicing, charges or ledger entries are produced from shipments yet (later phases).
- Demurrage/detention money, port charges and customs compliance checklists are left to the finance and compliance phases.
- Excel import, live MPS Ghana / ICUMS feeds and email notifications are future work.
