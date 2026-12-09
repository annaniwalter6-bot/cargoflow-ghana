import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { INVOICE_STATUSES, ITEM_TYPES, TAX_COMPONENTS, invoiceDisplayNumber, isEditable, moneyString } from "./constants";

const MIG = join(process.cwd(), "supabase", "migrations");
const documentsSql = readFileSync(join(MIG, "20261209100200_finance_documents.sql"), "utf8");
const taxSql = readFileSync(join(MIG, "20261209100300_finance_tax_components.sql"), "utf8");

/** Quoted values of the first `in (...)` list after the `column` definition line. */
function checkValues(source: string, column: string): string[] {
  const start = source.search(new RegExp(`\\n\\s+${column}\\s`));
  if (start === -1) throw new Error(`no column ${column}`);
  const m = /in \(([^)]*)\)/.exec(source.slice(start));
  if (!m) throw new Error(`no CHECK for ${column}`);
  return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}

describe("invoice vocabulary mirrors the database", () => {
  it("statuses and line types", () => {
    expect(checkValues(documentsSql, "status")).toEqual([...INVOICE_STATUSES]);
    expect(checkValues(documentsSql, "item_type")).toEqual([...ITEM_TYPES]);
  });

  it("tax components", () => {
    expect(checkValues(taxSql, "component")).toEqual([...TAX_COMPONENTS]);
  });

  it("only drafts are editable (matches the invoices_guard trigger)", () => {
    expect(documentsSql).toContain("raise exception 'Only draft invoices can be edited'");
    expect(INVOICE_STATUSES.filter(isEditable)).toEqual(["draft"]);
  });
});

describe("display helpers", () => {
  it("moneyString turns PostgREST numerics into 2-dp strings", () => {
    expect(moneyString(1500)).toBe("1500.00");
    expect(moneyString(12.5)).toBe("12.50");
    expect(moneyString(null)).toBe("0.00");
    expect(moneyString("7.1")).toBe("7.10");
  });

  it("drafts are labelled until the database assigns a number", () => {
    expect(invoiceDisplayNumber({ id: "a1b2c3d4-0000-0000-0000-000000000000", invoice_number: null })).toBe("Draft A1B2C3D4");
    expect(invoiceDisplayNumber({ id: "x", invoice_number: "INV-2026-000001" })).toBe("INV-2026-000001");
  });
});
