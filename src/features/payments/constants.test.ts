import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PAYMENT_METHODS, PAYMENT_STATUSES, suggestedDepositKey } from "./constants";

const sql = readFileSync(join(process.cwd(), "supabase", "migrations", "20261209100200_finance_documents.sql"), "utf8");
const table = sql.slice(sql.indexOf("create table public.client_payments"), sql.indexOf("create table public.payment_allocations"));
const values = (column: string) => {
  const line = table.split("\n").find((l) => new RegExp(`^\\s+${column}\\s`).test(l))!;
  return [.../in \(([^)]*)\)/.exec(line)![1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]);
};

describe("payment vocabulary mirrors the database", () => {
  it("methods and statuses", () => {
    expect(values("method")).toEqual([...PAYMENT_METHODS]);
    expect(values("status")).toEqual([...PAYMENT_STATUSES]);
  });

  it("suggests a deposit account per method and currency", () => {
    expect(suggestedDepositKey("cash", "GHS")).toBe("cash");
    expect(suggestedDepositKey("mobile_money", "GHS")).toBe("mobile_money");
    expect(suggestedDepositKey("bank_transfer", "USD")).toBe("bank_usd");
    expect(suggestedDepositKey("cheque", "GHS")).toBe("bank_ghs");
  });
});
