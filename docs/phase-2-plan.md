# Phase 2 — Clients & Shipments: plan

**Status:** In progress on `phase-2-wip`. Owner decisions recorded 2026-12-08 (see "Decisions").

## Decisions (owner-approved 2026-12-08)

| Topic | Decision |
|---|---|
| Transport modes | **Sea only**, load type **FCL** or **LCL**. Air/road can be added later as new `mode` values without breaking data. |
| Bookings | A booking is a shipment in its first status, **Booked**. One record from booking to close. Clients cannot create bookings. |
| References | Gap-free, per company, per direction, per year: **`IMP-2026-00001`**, **`EXP-2026-00001`**. Allocated inside the insert transaction; never reused. |
| Officer scope | **Enforced by direction in the database.** Import officers create/edit only imports, export officers only exports. Both can view all shipments. |

## Scope

1. **Clients:** detail page, edit, activate/deactivate, contacts (add/edit/remove, one primary).
2. **Shipments:** list (search, direction, status, client filters), create (= booking), detail, edit.
3. **Status timeline:** controlled transitions per direction, each change recorded in an append-only `shipment_status_events` table with actor, time and optional note.
4. **Containers:** per shipment; ISO 6346 container numbers with check-digit validation (TS and DB); size/type, seal, free days, discharge / gate-out / empty-return dates (demurrage maths comes in Phase 6).
5. **Client portal (read-only):** RLS lets portal users read their own shipments, containers and status history now; a simple read-only list appears in the portal. Full portal work stays in Phase 7.
6. **Dashboard:** "Active shipments" and "Containers at port" become live counts (no fabricated figures).

Out of scope: documents and vessel schedules (Phase 3), anything financial (Phases 4–5), customs/port compliance and demurrage (Phase 6).

## Status workflow (proposed — tell me if your team uses different milestones)

| Import | Export |
|---|---|
| Booked → In transit → Arrived at port → Customs clearance → Released → Delivered → Closed | Booked → Cargo received → Customs clearance → Loaded on vessel → In transit → Arrived at destination → Closed |

- **Cancelled** is allowed from any status before the cargo moves (Import: Booked; Export: Booked, Cargo received).
- One step back is allowed (to correct a mistake), with a required note. Closed and Cancelled are final.
- Transitions are enforced by a database trigger, not only the UI.

## Permissions (RBAC catalogue change)

Replace `shipments.create` / `shipments.update` with direction-scoped permissions:

| Permission | super_admin | managing_director | operations_manager | import_officer | export_officer | documentation_officer | operations_staff | accountant |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `shipments.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `shipments.manage_import` | ✅ | ✅ | ✅ | ✅ | — | — | — | — |
| `shipments.manage_export` | ✅ | ✅ | ✅ | — | ✅ | — | — | — |

"Manage" covers create, edit, status changes and containers for that direction. Client records keep their existing `clients.*` permissions.

## Database

- `shipments` (`company_id`, composite FK to `clients`, `reference` unique per company, `direction`, `mode`, `load_type`, `status`, Incoterm, ports, vessel/voyage, B/L number, ETD/ETA/ATA, cargo description, weight kg, volume m³, packages, assigned staff member, notes).
- `shipment_reference_counters` (row-locked counter per company/direction/year).
- `shipment_status_events` (append-only).
- `containers` (composite FK to `shipments`, unique container number per shipment).
- RLS on all; audit triggers on all; `company_id` immutable; client portal read policies.
- pgTAP: tenant isolation, direction enforcement, transitions, reference allocation, append-only history, portal isolation.

## Verification before asking for approval

typecheck, lint, Vitest, build, `db:reset` + pgTAP, Playwright E2E — all green in CI, then a Phase 2 verification report.
