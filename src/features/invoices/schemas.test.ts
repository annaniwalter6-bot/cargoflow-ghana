import { describe, expect, it } from "vitest";

import {
  MAX_LINES,
  endOfDayIso,
  invoiceHeaderSchema,
  invoiceLineSchema,
  invoiceListHref,
  issueInvoiceSchema,
  issuePathErrors,
  newInvoiceLinesSchema,
  parseInvoiceListParams,
  parseLinesJson,
  rejectInvoiceSchema,
  toInvoiceColumns,
  toLineColumns,
} from "./schemas";

const CLIENT = "11111111-1111-4111-8111-111111111111";
const SHIPMENT = "22222222-2222-4222-8222-222222222222";
const TAX = "33333333-3333-4333-8333-333333333333";

describe("invoiceHeaderSchema", () => {
  it("accepts a minimal draft and maps only writable columns", () => {
    const r = invoiceHeaderSchema.parse({ clientId: CLIENT, shipmentId: "", currency: "GHS", dueDate: "", notes: "" });
    expect(toInvoiceColumns(r)).toEqual({ client_id: CLIENT, shipment_id: null, currency: "GHS", due_date: null, notes: null });
  });

  it("requires a client and a supported currency", () => {
    const r = invoiceHeaderSchema.safeParse({ clientId: "", shipmentId: SHIPMENT, currency: "EUR", dueDate: "2026-13-01", notes: "" });
    expect(r.success).toBe(false);
    const errors = issuePathErrors(r.error!);
    expect(Object.keys(errors).sort()).toEqual(["clientId", "currency", "dueDate"]);
  });

  it("never carries status, number or totals (the database owns them)", () => {
    const r = invoiceHeaderSchema.parse({ clientId: CLIENT, shipmentId: SHIPMENT, currency: "USD", dueDate: "2027-01-31", notes: "x", status: "issued", total: 1 } as Record<string, unknown>);
    expect(Object.keys(toInvoiceColumns(r)).sort()).toEqual(["client_id", "currency", "due_date", "notes", "shipment_id"]);
  });
});

describe("invoiceLineSchema", () => {
  const base = { itemType: "service", description: "Customs clearance", quantity: "2", unitPrice: "1,250.50", taxCodeId: TAX };

  it("parses quantities and prices without computing amounts or tax", () => {
    const line = invoiceLineSchema.parse(base);
    expect(toLineColumns(line)).toEqual({ item_type: "service", description: "Customs clearance", quantity: 2, unit_price: 1250.5, tax_code_id: TAX });
  });

  it("rejects bad numbers", () => {
    for (const quantity of ["0", "-1", "1.2345", "abc", ""]) {
      expect(invoiceLineSchema.safeParse({ ...base, quantity }).success, quantity).toBe(false);
    }
    for (const unitPrice of ["-5", "1.234", "x", ""]) {
      expect(invoiceLineSchema.safeParse({ ...base, unitPrice }).success, unitPrice).toBe(false);
    }
    expect(invoiceLineSchema.safeParse({ ...base, quantity: "0.5", unitPrice: "0" }).success).toBe(true);
  });

  it("disbursements carry no tax", () => {
    const taxed = invoiceLineSchema.safeParse({ ...base, itemType: "disbursement" });
    expect(taxed.success).toBe(false);
    expect(issuePathErrors(taxed.error!)).toEqual({ taxCodeId: "Disbursements carry no tax" });
    expect(invoiceLineSchema.parse({ ...base, itemType: "disbursement", taxCodeId: "" }).taxCodeId).toBeNull();
  });

  it("requires a description of 2–300 characters", () => {
    expect(invoiceLineSchema.safeParse({ ...base, description: " a " }).success).toBe(false);
    expect(invoiceLineSchema.safeParse({ ...base, description: "x".repeat(301) }).success).toBe(false);
  });
});

describe("new invoice lines", () => {
  it("reports errors per line", () => {
    const raw = parseLinesJson(JSON.stringify([
      { itemType: "service", description: "OK line", quantity: "1", unitPrice: "10", taxCodeId: "" },
      { itemType: "service", description: "", quantity: "1", unitPrice: "10", taxCodeId: "" },
    ]));
    const r = newInvoiceLinesSchema.safeParse(raw);
    expect(r.success).toBe(false);
    expect(issuePathErrors(r.error!, "lines")).toEqual({ "lines.1.description": "Describe the line" });
  });

  it("allows an empty draft but caps the number of lines", () => {
    expect(newInvoiceLinesSchema.safeParse(parseLinesJson("")).success).toBe(true);
    const many = Array.from({ length: MAX_LINES + 1 }, () => ({ itemType: "service", description: "Line", quantity: "1", unitPrice: "1", taxCodeId: "" }));
    expect(newInvoiceLinesSchema.safeParse(many).success).toBe(false);
  });

  it("rejects malformed JSON", () => {
    expect(newInvoiceLinesSchema.safeParse(parseLinesJson("{not json")).success).toBe(false);
  });
});

describe("invoice list params", () => {
  it("validates every filter and falls back to safe defaults", () => {
    const p = parseInvoiceListParams({ q: "INV,(x)%", status: "bogus", client: "nope", basis: "x", from: "2026-02-30x", sort: "drop", dir: "up", page: "-3" });
    expect(p).toEqual({ q: "INV x", status: "", clientId: "", basis: "created", from: "", to: "", sort: "created_at", dir: "desc", page: 1 });
  });

  it("keeps valid filters and orders the date range", () => {
    const p = parseInvoiceListParams({ status: "draft", client: CLIENT, basis: "due", from: "2026-12-31", to: "2026-12-01", sort: "total", dir: "asc", page: "2" });
    expect(p).toMatchObject({ status: "draft", clientId: CLIENT, basis: "due", from: "2026-12-01", to: "2026-12-31", sort: "total", dir: "asc", page: 2 });
    expect(invoiceListHref(p)).toBe(`/invoices?status=draft&client=${CLIENT}&basis=due&from=2026-12-01&to=2026-12-31&sort=total&dir=asc&page=2`);
  });

  it("builds clean default links", () => {
    expect(invoiceListHref({})).toBe("/invoices");
    expect(endOfDayIso("2026-12-08")).toBe("2026-12-08T23:59:59.999Z");
  });
});

describe("approval workflow inputs", () => {
  it("requires a rejection reason of 3–500 characters", () => {
    expect(rejectInvoiceSchema.safeParse({ reason: "  " }).success).toBe(false);
    expect(rejectInvoiceSchema.safeParse({ reason: "no" }).success).toBe(false);
    expect(rejectInvoiceSchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
    expect(rejectInvoiceSchema.parse({ reason: "  Wrong NHIL rate " }).reason).toBe("Wrong NHIL rate");
  });

  it("issue date and exchange rate are optional; the database applies its defaults", () => {
    expect(issueInvoiceSchema.parse({ issueDate: "", exchangeRate: "" })).toEqual({ issueDate: null, exchangeRate: null });
    expect(issueInvoiceSchema.parse({ issueDate: "2026-12-09", exchangeRate: "15.25" })).toEqual({ issueDate: "2026-12-09", exchangeRate: "15.25" });
    for (const exchangeRate of ["0", "-1", "abc", "1.1234567"]) {
      expect(issueInvoiceSchema.safeParse({ issueDate: "", exchangeRate }).success, exchangeRate).toBe(false);
    }
    expect(issueInvoiceSchema.safeParse({ issueDate: "2026-02-31x", exchangeRate: "" }).success).toBe(false);
  });
});
