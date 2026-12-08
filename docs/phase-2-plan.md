# Phase 2 — Clients, Shipments & Logistics: plan

**Source of truth:** the owner's prompt in `docs/phase-2-requirements.md`. This file records decisions and design.
**Status:** In progress on `phase-2-wip` (draft PR #2 into `main`).

## Owner decisions (2026-12-08)

| Topic | Decision |
|---|---|
| References | Gap-free per company / direction / year: **`CFG-IMP-2026-00001`**, **`CFG-EXP-2026-00001`** (prompt wins over the earlier `IMP-…` answer). |
| Operational status | **Booked → In progress ⇄ On hold → Completed**, or **Cancelled**. Completed and Cancelled are final. A note is required for On hold and Cancelled. Milestones carry the detail. |
| Bookings | A booking is a shipment in status Booked. The "booking reference" field is the shipping line's booking number. Clients cannot create bookings. |
| Transport | Sea freight (FCL / LCL); `mode` is extensible. |
| Officer scope | Import officers create/edit imports only; export officers exports only (database-enforced). Both view everything. |
| Excel import | **CSV now.** Excel (.xlsx) is added in a later session where package installs are allowed. |

## Interpretation choices

- **Credit terms are financial information.** They live in a separate `client_credit_terms` table readable only with `finance.view` and editable only with `finance.manage` (Super Administrator, Managing Director, Accountant). Operational staff never receive them.
- **Client kind:** each client is a **company** or an **individual**; both can have contacts.
- **Milestones:** per-company templates for imports and exports (seeded with sensible defaults), editable by holders of `workflows.manage` (Super Administrator, Managing Director, Operations Manager). Each template milestone is *required* or *optional*. New shipments copy the active templates; optional milestones can be marked *Not applicable*; required ones cannot. Ad-hoc milestones can be added to a shipment. Every milestone change is written to an append-only history.
- **Supporting documents:** private Supabase Storage bucket, path `company/shipment/…`; metadata in `shipment_documents`, optionally linked to a milestone. Uploads go straight from the browser under Storage RLS; the server then registers the file.
- **Containers:** a company-wide **container master** (unique number, ISO 6346 check digit, size/type, shipping line). Shipments link containers with seal number and free days. **Movements** (empty collected, stuffed, gate-in, loaded, discharged, gate-out, empty returned) are append-only events; a wrong entry is voided with a reason, never edited.
- **Demurrage & detention** are tracked as **days and deadlines only** (no money — finance is excluded):
  - Import: demurrage = discharge → gate-out; detention = gate-out → empty return.
  - Export: detention = empty collected → gate-in; demurrage = gate-in → loaded.
  - Free days per shipment-container. Alerts: *due soon* (≤ 3 days) and *overdue*.
- **Vessel schedules:** manual entry and CSV import, with append-only change history. IMO numbers validated (check digit). Provider adapter interface with **Manual** and **CSV** providers working; **MPS Ghana** and **ICUMS** providers are declared but report "not configured" until authorised access exists — no scraping, no invented endpoints.
- **Tasks:** created/assigned by `tasks.manage` holders; assignees can progress/complete their own tasks. Overdue = past due and not done.
- **Activity history:** the shipment page merges status changes, milestone history, container movements, documents, tasks and audit entries into one timeline.
- **Dashboard (real data):** active imports, active exports, completed (last 30 days), containers in transit (loaded, not yet discharged), upcoming vessel arrivals (next 7 days), delayed shipments (active, ETA passed, no actual arrival), overdue tasks.

## New permissions

`workflows.manage` (SA, MD, OM), `vessels.view` (all staff), `vessels.manage` (SA, MD, OM, import & export officers). Shipment, document and task permissions as before.
