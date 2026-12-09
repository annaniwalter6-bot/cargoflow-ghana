# ADR 0009 — Phase 4, Task 6: financial dashboard and validation

Status: proposed (awaiting owner approval) · 2026-12-09

## Decisions
- **One read-only aggregate function** `public.finance_dashboard(company, from, to)` (migration
  `20261209130000_finance_dashboard.sql`). SECURITY DEFINER with an explicit `finance.view`
  check and every query scoped to the company; operational staff, portal users and other
  companies get `42501`. It only sums stored values; GHS equivalents use each document's own
  stored exchange rate via the existing `app.to_base()`.
- **Definitions** (shown on screen):
  - *Invoiced* — issued, non-voided invoices with an issue date in the period (total incl. tax
    and disbursements); *forwarding revenue* — their service lines only.
  - *Payments received* — recorded (not reversed) client payments received in the period.
  - *Outstanding receivables / overdue / ageing* — stored `balance_due` of open invoices,
    as of today (point in time, not period-bound).
  - *Expenses* — recorded (not reversed) expenses incurred in the period: operating (no
    shipment), shipment-related (linked to a shipment), recoverable disbursements (kept apart;
    never revenue or cost).
  - *Shipment profitability* — for shipments with invoices or costs in the period: service
    revenue of all issued invoices less all shipment costs; disbursements shown separately.
  - *Recent transactions* — latest 12 issued invoices, client payments, expenses, supplier
    payments (reversals labelled).
- **Screens:** the existing dashboard's finance cards now show live month figures (finance
  roles only) and link to `/dashboard/finance` (period presets and custom range, KPIs,
  profitability, ageing with most-overdue invoices, payments by method, expenses by category,
  recent transactions).

## Consequences
- There is no expense-entry screen yet (no Task 4 prompt was received); expenses recorded
  through the database appear in the dashboard. Invoices not linked to a shipment are not
  attributed to shipment profitability.
