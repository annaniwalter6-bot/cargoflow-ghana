import { describe, expect, it } from "vitest";

import { filterPortalInvoices, parsePortalInvoiceFilters, portalPaymentStatus } from "./invoice-filters";
import type { PortalInvoice } from "./types";

const inv = (o: Partial<PortalInvoice>): PortalInvoice => ({
  id: "i",
  client_id: "11111111-1111-4111-8111-111111111111",
  client_name: "Alpha",
  invoice_number: "INV-2026-000001",
  shipment_id: null,
  shipment_reference: "CFG-IMP-2026-00001",
  currency: "GHS",
  issue_date: "2026-12-01",
  due_date: "2026-12-31",
  subtotal_services: 100,
  subtotal_disbursements: 0,
  tax_total: 20,
  total: 120,
  amount_paid: 0,
  balance_due: 120,
  status: "issued",
  ...o,
});

describe("portal payment status", () => {
  it("derives the client-facing label from stored status, balance and due date", () => {
    expect(portalPaymentStatus(inv({}), "2026-12-09").label).toBe("Unpaid");
    expect(portalPaymentStatus(inv({ status: "partially_paid", balance_due: 20 }), "2026-12-09").label).toBe("Part-paid");
    expect(portalPaymentStatus(inv({ due_date: "2026-12-05" }), "2026-12-09").label).toBe("Overdue");
    expect(portalPaymentStatus(inv({ status: "paid", balance_due: 0, due_date: "2026-12-05" }), "2026-12-09").label).toBe("Paid");
    expect(portalPaymentStatus(inv({ status: "voided" }), "2026-12-09").label).toBe("Voided");
  });
});

describe("portal invoice filters", () => {
  const rows = [
    inv({ id: "a", invoice_number: "INV-2026-000001", shipment_reference: "CFG-IMP-2026-00001", issue_date: "2026-11-01", due_date: "2026-11-30" }),
    inv({ id: "b", invoice_number: "INV-2026-000002", shipment_reference: null, status: "paid", balance_due: 0, issue_date: "2026-12-05" }),
    inv({ id: "c", invoice_number: "INV-2026-000003", shipment_reference: "CFG-EXP-2026-00004", status: "partially_paid", balance_due: 5, client_id: "22222222-2222-4222-8222-222222222222" }),
  ];
  const ids = (f: Record<string, string>) => filterPortalInvoices(rows, parsePortalInvoiceFilters(f), "2026-12-09").map((r) => r.id);

  it("searches invoice numbers and shipment references", () => {
    expect(ids({ q: "000002" })).toEqual(["b"]);
    expect(ids({ q: "cfg-exp" })).toEqual(["c"]);
  });

  it("filters by status, overdue, issue date and account", () => {
    expect(ids({ status: "paid" })).toEqual(["b"]);
    expect(ids({ status: "overdue" })).toEqual(["a"]);
    expect(ids({ status: "partially_paid" })).toEqual(["c"]);
    expect(ids({ from: "2026-12-01" })).toEqual(["b", "c"]);
    expect(ids({ from: "2026-12-31", to: "2026-11-15" })).toEqual(["b", "c"]); // swapped range
    expect(ids({ account: "22222222-2222-4222-8222-222222222222" })).toEqual(["c"]);
  });

  it("ignores invalid filter values", () => {
    expect(parsePortalInvoiceFilters({ status: "draft", account: "x", from: "nope" })).toEqual({ q: "", status: "", from: "", to: "", account: "" });
  });
});
