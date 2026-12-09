# ADR 0006 — Phase 4, Task 2: invoice approval and issuance

Status: proposed (awaiting owner approval) · 2026-12-09

## Context
The Phase 3 RPCs already implement the workflow: `submit_invoice` (invoices.draft),
`approve_invoice`, `reject_invoice(reason)` and `issue_invoice(date, rate)` (invoices.approve;
the drafter can never approve or issue), with gap-free numbering, stale-tax-rate checks and
journal posting inside `issue_invoice`. Every status change is written to the append-only
audit log by the `invoices_audit` trigger. Task 2 adds the screens.

## Decisions
- **No database changes.** Server actions (`features/invoices/workflow-actions.ts`) re-check the
  permission, call the RPC, translate its error, revalidate, and redirect with `?event=` for a
  status banner. They never set status, numbers, dates or rates themselves.
- **Approval queue** `/invoices/approvals`: pending approval and approved-not-issued, oldest
  first; rows the viewer drafted are marked. Readable by `invoices.view`; actions need
  `invoices.approve`.
- **Invoice page** gains a progress strip (drafted → submitted → approved → issued, with who/when
  from the invoice row), an action card (submit / approve / reject with mandatory reason / issue
  with date and, for USD, an optional exchange rate) and an **approval history** built from the
  audit log (`history.ts`), so rejections remain visible even though `reject_invoice` clears
  `submitted_at`/`approved_at`. The drafter sees why they cannot approve.
- **Issue** needs an explicit confirmation step (it is final and posts to the ledger).
- **PDF**: no PDF library is installed and new packages cannot be added from this environment,
  so a small dependency-free PDF writer (`src/lib/pdf/simple-pdf.ts`, standard Helvetica,
  WinAnsi, A4, multi-page) renders invoices (`features/invoices/pdf.ts`) from stored data only.
  `GET /api/invoices/[id]/pdf` (invoices.view; 404 otherwise) streams it as an attachment and
  writes `app.invoice_pdf_downloaded` to the audit log. Unissued invoices print as
  "DRAFT INVOICE" with a watermark and no number. Amounts show the currency code (GHS) because
  the cedi sign is not in the standard PDF fonts.

## Consequences
- Voiding issued invoices (`void_invoice`) has no screen yet (payments/corrections task).
- Fonts are not embedded; non-Latin-1 characters print as "?".
