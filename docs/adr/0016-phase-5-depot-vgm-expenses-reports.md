# ADR 0016 — Phase 5 (steps 4–8): depot entry, VGM & B/L, expenses, shipment report, CEO overview

Date: 2026-12-10 · Status: proposed (awaiting owner approval)

## Context

The owner's workflow (2026-12-09) continues after the case is opened:

1. a field officer gets the container numbers at the depot and passes them to the documentation officer;
2. VGMs and records go to the shipping line for verification;
3. expenses are recorded on the case;
4. the accountant, CEO or approved staff generate a report per shipment;
5. the CEO tracks every shipment at a click and sees season totals.

On 2026-12-10 the owner asked to "build what's left". The owner was not available to answer questions, so the assumptions below were taken and are reported for approval.

## Decision

### 1. Field officers: Operations Staff, no new role

- The approved role list has 9 roles (CLAUDE.md). Instead of a 10th role, field officers use the **Operations Staff** role.
- That role gains the new permission `containers.record`. The permission is also held by the operations manager, the managing director and the super administrator.
- RBAC sync migration: `20261210125900_rbac_catalogue_sync_depot.sql`.
- A separate "Field Officer" role can still be added later if the owner prefers.

### 2. Depot entry (`/depot`, phone-first)

- The screen lists open cases, exports first, with search.
- `public.record_depot_container()` (SECURITY DEFINER, checks `containers.record`):
  - checks the number (ISO 6346);
  - creates the container master record if it is new;
  - links the container to the case and sets the seal;
  - optionally records a movement (empty collected, stuffed, gate-in, gate-out, empty returned).
- The function is safe to repeat. It refuses closed cases.
- Field officers still cannot link containers directly; the RLS on `shipment_containers` is unchanged.

### 3. VGM & B/L (case tab "VGM & B/L")

- `container_vgm` holds one record per container on a case: weight in kg (≤ 60,000), method 1 or 2, weighbridge ticket, weighed date, signatory, and the status draft → submitted → accepted ("Verified") / rejected (reason required).
  - Field officers record only drafts (the weighing).
  - Submitting and recording the shipping line's answer needs `documents.manage`.
  - A submitted weight cannot change silently: it must be set back to draft first.
- `shipment_documentation` holds one row per case: shipping instruction date and reference, draft B/L received and approved, final B/L issued, and release type (original / telex / sea waybill). Dates only, no money.
- Both tables are readable with `shipments.view`, locked once the case is closed, and audited.

### 4. Expenses (`/finance`, renamed "Expenses", and the case tab "Expenses")

- The screens use the Phase 3 `expenses` table, which posts to the ledger. There is no schema change.
- An expense is either:
  - paid now from a cash, bank or mobile money account; or
  - owed to a supplier (accounts payable). A supplier can be added by name on the form.
- An expense linked to a shipment can be marked as a recoverable **client disbursement**. Disbursements are never counted as a cost or as revenue.
- Corrections use the existing `reverse_expense` with a reason.
- Finance roles only (`finance.view` to see, `finance.manage` to record). Operational staff never see the tab.
- Expenses can still be recorded on completed cases, because costs often arrive late. Cancelled cases accept new expenses only from the Expenses page.
- Not idempotent: the button is disabled while saving. A `submission_id` like client payments' could be added later.

### 5. Profit per shipment and the per-shipment report

- `public.shipment_financials()` (finance.view) calculates in GHS, at each document's stored rate:
  - revenue = issued invoices' services, excluding tax;
  - costs = non-disbursement expenses;
  - margin, plus outstanding amounts and disbursements paid and invoiced.
- `GET /api/shipments/[id]/report` returns the PDF report. It covers the booking, vessel and dates, containers with VGM, customs and paperwork, milestones and stakeholders.
  - The financial section is added only for roles with `reports.financial.view` and `finance.view`. `?finance=0` leaves it out.
  - Who can download it: holders of `reports.operational.view` or `reports.financial.view` (super administrator, MD, accountant, operations manager).
  - Every download is audited.

### 6. CEO overview and season report (`/reports`)

- **Live shipments:** every booked, in-progress or on-hold case on one screen. Each row shows the status, next milestone (red when overdue), vessel ETA/ETD, customs and port stage, container count and VGM progress, with a PDF link.
- **Season report:** this month, this quarter, this year (default), last year, or a custom season (for example the cocoa main crop).
  - `public.season_report()` (`reports.operational.view`) gives shipments by direction and status, FCL/LCL, containers and TEU, average turnaround, a monthly breakdown, the top clients and the shipping lines.
  - A shipment counts in the period it was booked; cancelled shipments are excluded.
  - Finance roles also see revenue, costs, margin, receipts, receivables and profit per shipment, from the existing `finance_dashboard()`.
- "Reports" now sits under Overview in the sidebar.

### 7. Placeholder route removed

Every sidebar module now has its own page, so the `[module]` placeholder route was removed.

## Consequences

- Still deferred:
  - document upload from the portal;
  - email/SMS notifications;
  - supplier bill payment screens (`supplier_payments` exists in the database);
  - Excel export of reports;
  - automatic container tracking.
- Field officers see the whole case file read-only, like other Operations Staff.
