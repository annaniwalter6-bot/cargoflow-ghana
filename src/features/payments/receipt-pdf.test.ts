import { describe, expect, it } from "vitest";

import type { PaymentBundle } from "./queries";
import { receiptFileName, renderReceiptPdf } from "./receipt-pdf";

const latin1 = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join("");

function bundle(over: Partial<PaymentBundle["payment"]> = {}, allocated = "1300.00", unallocated = "200.00"): PaymentBundle {
  return {
    payment: {
      id: "p1",
      receipt_number: "RCT-2026-000004",
      client_id: "c1",
      received_on: "2026-12-09",
      amount: 1500,
      currency: "GHS",
      exchange_rate: 1,
      method: "mobile_money",
      reference: "MOMO-778899",
      notes: "Settlement for November",
      status: "recorded",
      deposit_account_id: "a1",
      created_by: null,
      created_at: "2026-12-09T10:00:00Z",
      reversed_at: null,
      reversed_by: null,
      reversal_reason: null,
      clients: { name: "Tema Importers Ltd", client_code: "TST-001", email: null, phone: null, address: "Tema", tin: "C0001" },
      ledger_accounts: { code: "1030", name: "Mobile money" },
      ...over,
    },
    allocations: [
      { id: "a1", invoice_id: "i1", amount: 1000, created_at: "", reversed_at: null, fx_journal_entry_id: null, invoices: { invoice_number: "INV-2026-000001", total: 1000, amount_paid: 1000, balance_due: 0, status: "paid", currency: "GHS" } },
      { id: "a2", invoice_id: "i2", amount: 300, created_at: "", reversed_at: null, fx_journal_entry_id: null, invoices: { invoice_number: "INV-2026-000002", total: 500, amount_paid: 300, balance_due: 200, status: "partially_paid", currency: "GHS" } },
    ],
    allocated,
    unallocated,
  };
}

const company = { name: "Pincale Bridge", address: "Accra", tin: "C0009" };

describe("receipt PDF", () => {
  it("prints the stored receipt with its allocation breakdown", () => {
    const out = latin1(renderReceiptPdf(bundle(), company));
    expect(out.startsWith("%PDF-1.4")).toBe(true);
    for (const t of ["(PAYMENT RECEIPT)", "(RCT-2026-000004)", "(09 Dec 2026)", "(Mobile money)", "(MOMO-778899)", "(Tema Importers Ltd)",
      "(INV-2026-000001)", "(INV-2026-000002)", "(GHS 1,000.00)", "(GHS 300.00)", "(GHS 1,300.00)", "(GHS 200.00)", "(GHS 1,500.00)", "(Held as client credit)"]) {
      expect(out, t).toContain(t);
    }
    expect(out).not.toContain("(REVERSED)");
  });

  it("marks reversed receipts and shows the exchange rate for USD", () => {
    const out = latin1(renderReceiptPdf(bundle({ status: "reversed", reversal_reason: "Bounced", currency: "USD", exchange_rate: 15.5 }), company));
    expect(out).toContain("(REVERSED)");
    expect(out).toContain("(Rate: 15.5 GHS per USD)");
    expect(out).toContain("(USD 1,500.00)");
    expect(out).toContain("(This payment was reversed: Bounced)");
  });

  it("names the file after the receipt number", () => {
    expect(receiptFileName(bundle())).toBe("RCT-2026-000004.pdf");
  });
});
