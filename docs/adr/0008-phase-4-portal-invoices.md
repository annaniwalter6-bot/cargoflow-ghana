# ADR 0008 — Phase 4, Task 5: client portal invoices

Status: proposed (awaiting owner approval) · 2026-12-09

## Context
Portal users have no RLS access to any finance table, and that stays so. A row-level policy on
`invoices` would have exposed whole rows, including internal columns such as
`rejection_reason` (approval comments, which persist after re-approval), `drafted_by`,
`approved_by` and exchange-rate/journal links.

## Decisions
- **Client-safe functions, like `portal_list_shipments()`** (migration
  `20261209120000_portal_invoices.sql`, SECURITY DEFINER, `search_path = ''`):
  `portal_list_invoices`, `portal_get_invoice`, `portal_invoice_lines`, `portal_invoice_taxes`,
  `portal_invoice_payments`, `portal_list_payments`. Each returns only:
  - invoices of clients linked to the caller (`app.portal_client_ids()`), and
  - only issued invoices (issued, partially paid, paid, voided) with an invoice number —
    never draft, pending approval or approved-but-unissued;
  - an explicit column list without staff, approval, accounting or deposit details.
  Staff get empty results from them. No new grants or policies on finance tables.
- **Screens:** `/portal/invoices` (search by invoice number or shipment reference; filter by
  payment status incl. overdue, issue date range, and account when several are linked),
  `/portal/invoices/[id]` (lines, VAT/NHIL/GETFund, totals, paid, outstanding, payment history,
  PDF), `/portal/payments` (receipts and the invoices they settled), portal tabs, and an
  invoice summary on the portal overview. Anything not returned by the functions is a 404.
- **PDF:** `GET /api/portal/invoices/[id]/pdf` (portal users only) reuses the invoice PDF
  renderer with data from the portal functions; downloads are audited.
- Payment status shown to clients (Unpaid / Part-paid / Paid / Overdue / Voided) is derived
  from the stored status, balance and due date; amounts are the database's values.

## Consequences
- Receipt PDFs are not yet downloadable from the portal (staff can download them).
