# ADR 0005 — Phase 4, Task 1: invoice management screens

Status: proposed (awaiting owner approval) · 2026-12-09

## Context
Phase 3/3.1 built the invoice database: drafts, lines, tax codes and effective-dated rates,
trigger-computed amounts/tax/totals, and the submit → approve → issue RPCs. Task 1 adds the
screens finance staff use to draft invoices. Approval, payments, expenses, the client portal
and the finance dashboard are out of scope.

## Decisions
- **No new database objects.** Screens write only the columns granted to `authenticated`
  (`invoices`: client, shipment, currency, due date, notes; `invoice_items`: type,
  description, quantity, unit price, tax code, sort order). Numbers, status, `drafted_by`,
  amounts, tax rows, ledger accounts and totals are set by the existing triggers; the UI only
  formats them (`moneyString` → `formatMoney`) and groups the per-line tax rows by component.
- **Authorization** is re-checked in every page (`invoices.view`) and server action
  (`invoices.draft`); RLS, column grants and the draft-only guards re-enforce it. Portal users
  are redirected away by the staff layout and have no invoice RLS access.
- **Create** posts the header and all lines; the lines go in one insert statement (all or
  none), and the header is deleted again if they fail, so no half-saved draft remains.
- **Edit** saves the header and each line independently (each is one atomic statement), so the
  totals panel always shows what the database computed after each save. Switching a line
  between service and disbursement clears `account_id` so the trigger picks the matching
  account. Forms use `onSubmit` + `startTransition`, keyed on stored values (React 19 reset).
- **Only drafts are editable.** Pending/approved/issued/paid/voided invoices render read-only;
  the edit route shows a locked notice. A draft returned by an approver shows its reason.
- **Preview** is a printable staff-only rendering marked "DRAFT INVOICE" with no number until
  issue. There is deliberately no "Submit for approval" button (approval workflow is a later task).
- Due date may be left blank: `issue_invoice` fills it from the client's credit terms.
- List filters are URL-driven: search (invoice number, client name/code, shipment reference),
  client, status, and a date range on created / issue / due date.

## Consequences
- Drafts can be created and edited but not yet submitted from the UI.
- Deleting a whole draft invoice is possible in the database but has no button yet.
