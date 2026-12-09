import { describe, expect, it } from "vitest";

import { historyFromAudit, type InvoiceAuditRow } from "./history";

const row = (p: Partial<InvoiceAuditRow> & Pick<InvoiceAuditRow, "action" | "created_at">): InvoiceAuditRow => ({
  actor_id: "u1",
  old_status: null,
  new_status: null,
  rejection_reason: null,
  invoice_number: null,
  ...p,
});

describe("historyFromAudit", () => {
  it("builds the approval trail from status changes only, in time order", () => {
    const events = historyFromAudit([
      row({ action: "invoices.update", created_at: "2026-12-09T10:05:00Z", old_status: "approved", new_status: "issued", invoice_number: "INV-2026-000001", actor_id: "md" }),
      row({ action: "invoices.insert", created_at: "2026-12-09T09:00:00Z", new_status: "draft", actor_id: "acc" }),
      row({ action: "invoices.update", created_at: "2026-12-09T09:10:00Z", old_status: "draft", new_status: "draft", actor_id: "acc" }), // edit
      row({ action: "invoices.update", created_at: "2026-12-09T09:20:00Z", old_status: "draft", new_status: "pending_approval", actor_id: "acc" }),
      row({ action: "invoices.update", created_at: "2026-12-09T09:30:00Z", old_status: "pending_approval", new_status: "draft", rejection_reason: "Wrong rate", actor_id: "md" }),
      row({ action: "invoices.update", created_at: "2026-12-09T09:40:00Z", old_status: "draft", new_status: "pending_approval", actor_id: "acc" }),
      row({ action: "invoices.update", created_at: "2026-12-09T10:00:00Z", old_status: "pending_approval", new_status: "approved", actor_id: "md" }),
    ]);
    expect(events.map((e) => e.kind)).toEqual(["drafted", "submitted", "sent_back", "submitted", "approved", "issued"]);
    expect(events[2]).toMatchObject({ label: "Sent back to draft", detail: "Wrong rate", actorId: "md" });
    expect(events[5]).toMatchObject({ label: "Issued", detail: "INV-2026-000001", at: "2026-12-09T10:05:00Z" });
  });

  it("labels payment and void transitions and ignores other actions", () => {
    const events = historyFromAudit([
      row({ action: "invoices.update", created_at: "2026-12-10T00:00:00Z", old_status: "issued", new_status: "partially_paid" }),
      row({ action: "invoices.update", created_at: "2026-12-11T00:00:00Z", old_status: "partially_paid", new_status: "paid" }),
      row({ action: "invoices.delete", created_at: "2026-12-12T00:00:00Z", old_status: "draft" }),
    ]);
    expect(events.map((e) => e.label)).toEqual(["Part-paid", "Paid"]);
  });
});
