import { describe, expect, it } from "vitest";

import { issuePathErrors } from "@/features/invoices/schemas";

import { parseAllocationsJson, parsePaymentListParams, paymentListHref, paymentSchema, reversePaymentSchema, toRpcAllocations } from "./schemas";

const CLIENT = "11111111-1111-4111-8111-111111111111";
const ACCOUNT = "22222222-2222-4222-8222-222222222222";
const INV1 = "33333333-3333-4333-8333-333333333331";
const INV2 = "33333333-3333-4333-8333-333333333332";
const SUB = "44444444-4444-4444-8444-444444444444";

const base = {
  clientId: CLIENT,
  receivedOn: "2026-12-09",
  amount: "1,500",
  currency: "GHS",
  exchangeRate: "",
  method: "mobile_money",
  depositAccountId: ACCOUNT,
  reference: "MOMO-123",
  notes: "",
  submissionId: SUB,
  allocations: [] as unknown,
};

describe("paymentSchema", () => {
  it("normalises amounts and accepts an unallocated payment (client credit)", () => {
    const v = paymentSchema.parse(base);
    expect(v.amount).toBe("1500.00");
    expect(v.exchangeRate).toBeNull();
    expect(v.notes).toBeNull();
    expect(v.allocations).toEqual([]);
  });

  it("accepts full and partial allocations across several invoices", () => {
    const v = paymentSchema.parse({ ...base, allocations: [{ invoiceId: INV1, amount: "1000" }, { invoiceId: INV2, amount: "499.5" }] });
    expect(toRpcAllocations(v.allocations)).toEqual([
      { invoice_id: INV1, amount: 1000 },
      { invoice_id: INV2, amount: 499.5 },
    ]);
  });

  it("refuses allocations above the payment, duplicates and bad amounts", () => {
    const over = paymentSchema.safeParse({ ...base, allocations: [{ invoiceId: INV1, amount: "1000" }, { invoiceId: INV2, amount: "500.01" }] });
    expect(issuePathErrors(over.error!)).toEqual({ allocations: "The amounts applied to invoices add up to more than the payment" });
    const dup = paymentSchema.safeParse({ ...base, allocations: [{ invoiceId: INV1, amount: "1" }, { invoiceId: INV1, amount: "2" }] });
    expect(issuePathErrors(dup.error!).allocations).toBe("Each invoice can be selected only once");
    const bad = paymentSchema.safeParse({ ...base, allocations: [{ invoiceId: INV1, amount: "0" }] });
    expect(issuePathErrors(bad.error!)).toEqual({ "allocations.0.amount": "Enter an amount above 0 (up to 2 decimals)" });
  });

  it("validates the required payment fields", () => {
    const r = paymentSchema.safeParse({ ...base, clientId: "", amount: "-5", method: "bitcoin", receivedOn: "", submissionId: "x", depositAccountId: "" });
    expect(Object.keys(issuePathErrors(r.error!)).sort()).toEqual(["amount", "clientId", "depositAccountId", "method", "receivedOn", "submissionId"]);
  });

  it("validates the optional exchange rate", () => {
    expect(paymentSchema.parse({ ...base, currency: "USD", exchangeRate: "15.5" }).exchangeRate).toBe("15.5");
    expect(paymentSchema.safeParse({ ...base, currency: "USD", exchangeRate: "0" }).success).toBe(false);
  });

  it("parses the hidden allocations field defensively", () => {
    expect(parseAllocationsJson("")).toEqual([]);
    expect(parseAllocationsJson("{bad")).toBeNull();
  });
});

describe("reversal and list params", () => {
  it("requires a reversal reason", () => {
    expect(reversePaymentSchema.safeParse({ reason: "no" }).success).toBe(false);
    expect(reversePaymentSchema.parse({ reason: " Bounced cheque " }).reason).toBe("Bounced cheque");
  });

  it("validates filters and builds links", () => {
    const p = parsePaymentListParams({ q: "RCT,(1)", method: "cash", status: "reversed", client: CLIENT, from: "2026-12-31", to: "2026-12-01", sort: "amount", dir: "asc", page: "2" });
    expect(p).toEqual({ q: "RCT 1", clientId: CLIENT, method: "cash", status: "reversed", from: "2026-12-01", to: "2026-12-31", sort: "amount", dir: "asc", page: 2 });
    expect(paymentListHref(p)).toBe(`/payments?q=RCT+1&client=${CLIENT}&method=cash&status=reversed&from=2026-12-01&to=2026-12-31&sort=amount&dir=asc&page=2`);
    expect(parsePaymentListParams({ method: "x", status: "y", sort: "z" })).toMatchObject({ method: "", status: "", sort: "received_on", dir: "desc" });
    expect(paymentListHref({})).toBe("/payments");
  });
});
