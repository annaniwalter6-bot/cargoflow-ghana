# ADR 0021 — Supplier bills and payments

Date: 2026-12-10 · Status: proposed (awaiting owner approval)

## Context

Phase 3 already records expenses owed to a supplier (credit to accounts payable) and supplier payments (debit payables, credit cash), with reversals. There was no screen to see what each supplier is owed or to pay them. Owner request 2026-12-10: "supplier bills".

## Decision

- **Suppliers** page (`/suppliers`, finance roles): totals owed and overdue, a list per supplier (owed, overdue, oldest unpaid due date, last payment), views Active / We owe / All, search, and "Add a supplier" (finance.manage).
- **Supplier page** (`/suppliers/[id]`):
  - **Pay this supplier**: amount, GHS/USD (rate optional), method, paid from, reference.
  - **Record a bill**: the existing expense form, fixed to this supplier and defaulting to "owed"; it can be linked to a shipment so it counts in that shipment's profit.
  - **Bills**: due date, GHS amount (original currency beside it), unpaid part, and status Paid / Part paid / Unpaid / Overdue.
  - **Payments**: listed with reversal by reason.
  - **Edit details**: payment terms, contacts and TIN; suppliers can be made inactive.
- **Balances come from the ledger.** Payments are not matched to individual bills. Like a supplier statement, the balance is applied to the newest bills, so the oldest bills count as paid first.
  - A bill's due date is its date plus the supplier's payment terms (0 = due on receipt).
  - Amounts are in GHS at each document's recorded rate.
- **Migration** `20261211100000_supplier_bills.sql`:
  - `supplier_payments.submission_id`, unique per company: a double submit is refused and reported as already recorded.
  - `supplier_open_bills(company, supplier?)` and `supplier_balances(company)`: SECURITY DEFINER, `finance.view` only.
  - pgTAP `150_supplier_bills.test.sql` (18).
- **Navigation:** "Suppliers" in the Finance group (finance.view). Operational roles never see it.

## Later

Matching a payment to specific bills, supplier statements (PDF), and withholding tax on supplier payments.
