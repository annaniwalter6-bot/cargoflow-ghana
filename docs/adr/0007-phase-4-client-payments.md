# ADR 0007 — Phase 4, Task 3: client payments and receipts

Status: proposed (awaiting owner approval) · 2026-12-09

## Context
Phase 3 built `client_payments` and `payment_allocations` with triggers that assign gap-free
receipt numbers, resolve exchange rates, post journals, enforce allocation rules (same client
and currency, issued/unpaid invoice, within the invoice balance and the unallocated payment),
keep invoice `amount_paid`/status in step, post realised FX differences, and
`reverse_client_payment` for reversals. Unallocated money stays as client credit (owner decision).

## Decisions
- **One small migration** (`20261209110000_finance_payment_recording.sql`), no business logic
  duplicated:
  - `record_client_payment(...)` — SECURITY INVOKER; inserts the payment and its allocations in
    **one transaction** (the existing triggers do all the work), so a failed allocation never
    leaves a half-recorded receipt.
  - **Idempotency:** `client_payments.submission_id` (unique per company). The form carries an id
    generated per page load; a double submit, retried request or concurrent duplicate returns
    the already-recorded payment instead of recording it twice.
  - `allocate_client_payment(payment, allocations)` — apply remaining credit later (adjustment).
  - Allocations are inserted one statement at a time, and a new end-of-statement trigger refuses
    any insert that allocates more than the payment (row triggers could not see sibling rows of
    a multi-row INSERT — a gap found while building this task).
- **Look-alike duplicates:** before recording, the server checks for a recorded payment with
  the same client, amount, currency and reference (or date when no reference) and asks the user
  to confirm.
- **Screens:** `/payments` (search; client, method, status, date filters), `/payments/new`
  (client, date, amount, currency, optional rate for USD, method, deposit account suggested
  per method/currency, reference, description, invoice selection with full/partial amounts and
  "apply oldest first"), `/payments/[id]` (allocation breakdown with database balances and
  statuses, client credit, apply credit, reverse with reason), invoice page "Payments" history
  and "Record payment".
- **Receipts:** `GET /api/payments/[id]/receipt` (finance.view) renders a PDF with the existing
  dependency-free writer; reversed receipts are watermarked; downloads are audited.
- Balances shown are the database's `balance_due`. The only sums done in the UI are the
  payment's applied total and remaining credit (payment amount minus its stored allocations),
  using BigInt minor units; the database enforces the same limits.
- Permissions: view needs `finance.view`, record/allocate/reverse need `finance.manage`
  (accountant, super admin). Clients and operational staff have neither.

## Consequences
- Refunding client credit in cash is not supported (credit can only be applied to invoices or
  the payment reversed).
