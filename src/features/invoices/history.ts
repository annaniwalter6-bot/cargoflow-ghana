/**
 * Approval history derived from the append-only audit log. The workflow RPCs
 * update `invoices.status`, and the `invoices_audit` trigger records every
 * change with its actor and timestamp — so the history survives a rejection
 * (which clears submitted_at / approved_at on the invoice itself).
 */

export type InvoiceAuditRow = {
  action: string;
  actor_id: string | null;
  created_at: string;
  old_status: string | null;
  new_status: string | null;
  rejection_reason: string | null;
  invoice_number: string | null;
};

export type HistoryKind = "drafted" | "submitted" | "approved" | "sent_back" | "issued" | "partially_paid" | "paid" | "voided" | "status";

export type HistoryEvent = {
  kind: HistoryKind;
  label: string;
  at: string;
  actorId: string | null;
  detail: string | null;
};

const LABELS: Record<HistoryKind, string> = {
  drafted: "Draft created",
  submitted: "Submitted for approval",
  approved: "Approved",
  sent_back: "Sent back to draft",
  issued: "Issued",
  partially_paid: "Part-paid",
  paid: "Paid",
  voided: "Voided",
  status: "Status changed",
};

function classify(from: string | null, to: string | null): HistoryKind | null {
  if (!to || from === to) return null;
  if (to === "pending_approval") return "submitted";
  if (to === "approved") return "approved";
  if (to === "draft" && (from === "pending_approval" || from === "approved")) return "sent_back";
  if (to === "issued" && from === "approved") return "issued";
  if (to === "partially_paid") return "partially_paid";
  if (to === "paid") return "paid";
  if (to === "voided") return "voided";
  return "status";
}

/** Turns audit rows (any order) into a chronological list of workflow events. */
export function historyFromAudit(rows: InvoiceAuditRow[]): HistoryEvent[] {
  const events: HistoryEvent[] = [];
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const r of sorted) {
    let kind: HistoryKind | null = null;
    if (r.action === "invoices.insert") kind = "drafted";
    else if (r.action === "invoices.update") kind = classify(r.old_status, r.new_status);
    if (!kind) continue;
    const detail =
      kind === "sent_back"
        ? r.rejection_reason
        : kind === "issued"
          ? r.invoice_number
          : kind === "status" && r.new_status
            ? `${r.old_status ?? "?"} → ${r.new_status}`
            : null;
    events.push({ kind, label: LABELS[kind], at: r.created_at, actorId: r.actor_id, detail });
  }
  return events;
}
