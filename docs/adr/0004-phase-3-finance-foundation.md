# ADR 0004 — Phase 3: Finance foundation (database only)

- **Status:** Proposed — awaiting owner approval (branch `phase-3-wip`)
- **Date:** 2026-12-08
- **Scope:** Database schema, posting rules, security policies and pgTAP tests only. No finance screens, server actions or dashboards (owner instruction: "database foundation and security policies only").

## Decisions

1. **Double-entry ledger is the single source of financial truth.** Every money document (issued invoice, client receipt, expense, supplier payment, FX difference) posts a balanced `journal_entries` + `journal_lines` record in the same transaction. Balance is checked when an entry is posted and again by a deferred constraint trigger at commit.
2. **Corrections are reversals, never edits or deletions.** Posted entries, issued invoices, receipts, allocations, expenses, supplier payments and exchange rates are immutable. `void_invoice`, `reverse_client_payment`, `reverse_expense`, `reverse_supplier_payment` and `reverse_journal_entry` post mirrored entries linked both ways (`reversal_of_id` / `reversed_by_entry_id`). Only drafts can be deleted.
3. **Disbursements are never revenue.** Invoice lines are `service` (credited to a revenue account) or `disbursement` (credited to the *Recoverable client disbursements* asset, 1150). Disbursement expenses debit that same asset and must name the client. Enforced by triggers and checks, not by the UI.
4. **Money is `numeric(18,2)`; rates are `numeric(18,6)`.** Each document stores its own currency and the rate used. Journal lines are always in the company base currency (GHS); the entry keeps the document currency and rate for traceability.
5. **Historical exchange rates** live in the append-only `exchange_rates` table. A document uses the latest rate effective on or before its date (or an explicitly supplied rate). It fails if none exists, and never silently uses a stale value.
6. **Realised FX differences** on foreign-currency invoices settled at a different rate are posted per allocation (Dr/Cr receivables vs. FX gain 4900 / FX loss 6900) and reversed with the receipt.
7. **Partial and split payments** use `payment_allocations`. One receipt can settle many invoices, and one invoice can be settled by many receipts. Allocations must match the client and currency and cannot exceed the receipt's unallocated amount or the invoice balance. Unallocated receipts remain a client credit in receivables.
8. **Invoice workflow and separation of duties:** draft → pending_approval → approved → issued → partially_paid/paid, or voided. Drafting needs `invoices.draft`; approve, issue, send back and void need `invoices.approve` (Super Admin, Managing Director). The drafter can neither approve nor issue their own invoice.
9. **Gap-free numbering** per company, document type and year (`INV-`, `RCT-`, `PAY-`, `EXPN-`, `JE-YYYY-NNNNNN`) through row-locked `document_sequences`. A rejected document rolls back its number.
10. **Access:** all finance tables need `finance.view`/`finance.manage` (or `invoices.*`) through RLS. The Phase 1 DB guard already restricts these permissions to Super Admin, Managing Director and Accountant. Financial rows in `audit_logs` (`is_financial`) are visible only with `finance.view`, even to holders of `audit.view`. Portal users see no finance data in Phase 3.
11. **Reuse:** clients, shipments, `client_credit_terms` (default invoice due dates), `shipping_lines` (supplier link), `companies.base_currency`, the permission catalogue, `audit_row_change` and the composite `(id, company_id)` tenant keys. Every finance table also has a direct cascading FK to `companies` so deleting a company (E2E reseeding) cascades cleanly.

## Consequences / deferred

- No UI or server actions yet; the next finance module builds on these RPCs.
- Supplier payments are not yet matched to individual supplier bills, and USD payables have no FX revaluation (receivables do).
- No period locking or closing, tax returns or bank reconciliation yet.
- The portal does not yet show issued invoices (owner requirement from Phase 1, to be done with the invoice UI).
