import { describe, expect, it } from "vitest";

import { invoicePdfFileName, pdfMoney, renderInvoicePdf } from "./pdf";
import type { InvoiceBundle } from "./queries";

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join("");

function bundle(overrides: Partial<InvoiceBundle["invoice"]> = {}, lineCount = 2): InvoiceBundle {
  const lines = Array.from({ length: lineCount }, (_, i) => ({
    id: `line-${i}`,
    item_type: i === 1 ? "disbursement" : "service",
    description: i === 1 ? "Port charges paid on behalf" : `Customs clearance ${i}`,
    quantity: i === 1 ? 1 : 2,
    unit_price: i === 1 ? 300 : 500,
    amount: i === 1 ? 300 : 1000,
    tax_code_id: i === 1 ? null : "std",
    tax_amount: i === 1 ? 0 : 200,
    tax_date: "2026-12-09",
    sort_order: i,
    created_at: "2026-12-09T09:00:00Z",
  }));
  return {
    invoice: {
      id: "a1b2c3d4-0000-4000-8000-000000000000",
      invoice_number: null,
      status: "pending_approval",
      currency: "GHS",
      client_id: "c",
      shipment_id: "s",
      issue_date: null,
      due_date: null,
      notes: "Bill of lading MAEU123",
      subtotal_services: 1000,
      subtotal_disbursements: 300,
      tax_total: 200,
      total: 1500,
      amount_paid: 0,
      balance_due: 1500,
      drafted_by: null,
      submitted_at: null,
      approved_by: null,
      approved_at: null,
      issued_by: null,
      issued_at: null,
      rejection_reason: null,
      created_at: "2026-12-09T09:00:00Z",
      updated_at: "2026-12-09T09:00:00Z",
      clients: { name: "Tema Importers Ltd", client_code: "TST-001", email: "ap@tema.example", phone: null, address: "Community 1, Tema", tin: "C0001234567" },
      shipments: { reference: "CFG-IMP-2026-00001", commodity: "Frozen fish", direction: "import" },
      ...overrides,
    },
    lines,
    taxes: [
      { item_id: "line-0", component: "vat", rate: 15, amount: 150 },
      { item_id: "line-0", component: "nhil", rate: 2.5, amount: 25 },
      { item_id: "line-0", component: "getfund", rate: 2.5, amount: 25 },
    ],
    taxCodes: { std: { code: "STD", name: "Standard rated" } },
  };
}

const company = { name: "Pincale Bridge", address: "Accra", phone: "+233 30 000 0000", email: "info@example.com", tin: "C0009999999" };

describe("invoice PDF", () => {
  it("prints the stored invoice: parties, shipment, lines, tax breakdown and totals", () => {
    const out = latin1(renderInvoicePdf(bundle({ status: "issued", invoice_number: "INV-2026-000007", issue_date: "2026-12-09", due_date: "2027-01-08" }), company));
    expect(out.startsWith("%PDF-1.4")).toBe(true);
    for (const text of [
      "(TAX INVOICE)",
      "(INV-2026-000007)",
      "(09 Dec 2026)",
      "(08 Jan 2027)",
      "(Pincale Bridge)",
      "(Tema Importers Ltd)",
      "(TIN: C0001234567)",
      "(CFG-IMP-2026-00001)",
      "(Customs clearance 0)",
      "(Port charges paid on behalf)",
      "(VAT \\(15%\\))",
      "(NHIL \\(2.5%\\))",
      "(GETFund Levy \\(2.5%\\))",
      "(GHS 150.00)",
      "(GHS 200.00)",
      "(GHS 1,500.00)",
      "(Balance due)",
    ]) {
      expect(out, text).toContain(text);
    }
    expect(out).not.toContain("(DRAFT)");
  });

  it("marks unissued invoices as drafts without inventing a number", () => {
    const out = latin1(renderInvoicePdf(bundle(), company));
    expect(out).toContain("(DRAFT INVOICE)");
    expect(out).toContain("(DRAFT)"); // watermark
    expect(out).toContain("(Assigned on issue)");
    expect(out).not.toMatch(/INV-\d{4}-\d{6}/);
    expect(out).not.toContain("(Balance due)");
  });

  it("paginates long invoices and numbers the pages", () => {
    const out = latin1(renderInvoicePdf(bundle({}, 60), company));
    const pages = Number(/\/Type \/Pages \/Count (\d+)/.exec(out)![1]);
    expect(pages).toBeGreaterThan(1);
    expect(out).toContain(`(Page ${pages} of ${pages})`);
  });

  it("formats money with the currency code and builds a safe file name", () => {
    expect(pdfMoney(1500, "GHS")).toBe("GHS 1,500.00");
    expect(pdfMoney(-12.5, "USD")).toBe("-USD 12.50");
    expect(invoicePdfFileName(bundle({ invoice_number: "INV-2026-000007" }))).toBe("INV-2026-000007.pdf");
    expect(invoicePdfFileName(bundle())).toBe("DRAFT-A1B2C3D4.pdf");
  });
});
