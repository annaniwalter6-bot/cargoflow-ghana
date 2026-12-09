import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  COMPLIANCE_STAGES,
  DECLARATION_STATUSES,
  DECLARATION_TYPES,
  PERMIT_STATUSES,
  PERMIT_TYPES,
  PERMIT_DEFAULT_AGENCY,
} from "./constants";
import { complianceHref, groupOf, parseComplianceParams, permitNeedsAttention, STAGE_GROUPS } from "./list-params";
import { declarationSchema, permitSchema } from "./schemas";

const SQL = readFileSync(join(__dirname, "../../../supabase/migrations/20261210120000_customs_port.sql"), "utf8");
const listIn = (col: string) => {
  const m = SQL.match(new RegExp(`${col}\\s+text not null(?: default '\\w+')? check \\(${col} in \\(([^)]*)\\)`, "s"));
  if (!m) throw new Error(`CHECK for ${col} not found`);
  return m[1]!.split(",").map((x) => x.trim().replace(/'/g, ""));
};

const UUID = "0b9d7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";

describe("vocabulary matches the database", () => {
  it("declaration types and statuses", () => {
    expect([...DECLARATION_TYPES]).toEqual(listIn("declaration_type"));
    expect([...DECLARATION_STATUSES]).toEqual(listIn("status").slice(0, DECLARATION_STATUSES.length));
  });
  it("permit types and statuses", () => {
    expect([...PERMIT_TYPES]).toEqual(listIn("permit_type"));
    expect(SQL).toContain(`check (status in (${PERMIT_STATUSES.map((s) => `'${s}'`).join(", ")}))`);
    for (const t of PERMIT_TYPES) expect(PERMIT_DEFAULT_AGENCY[t]).toBeDefined();
  });
  it("every stage from the view is labelled and grouped", () => {
    for (const st of COMPLIANCE_STAGES) expect(SQL).toContain(`'${st}'`);
    const grouped = Object.values(STAGE_GROUPS).flatMap((g) => [...g.stages]);
    expect(grouped.sort()).toEqual([...COMPLIANCE_STAGES].sort());
  });
  it("no money columns", () => {
    expect(SQL).not.toMatch(/numeric\s*\(/);
  });
});

describe("schemas", () => {
  const decl = {
    id: "", shipmentId: UUID, declarationType: "import", declarationNumber: "", status: "draft", lodgedOn: "", assessedOn: "",
    dutyPaidOn: "", releasedOn: "", dutyReceiptReference: "", queryDetails: "", notes: "",
  };
  it("a draft needs no number; a lodged declaration does", () => {
    expect(declarationSchema.safeParse(decl).success).toBe(true);
    expect(declarationSchema.safeParse({ ...decl, status: "lodged" }).success).toBe(false);
    expect(declarationSchema.safeParse({ ...decl, status: "lodged", declarationNumber: "40126001234" }).success).toBe(true);
  });
  it("a query needs details", () => {
    expect(declarationSchema.safeParse({ ...decl, status: "query", declarationNumber: "1" }).success).toBe(false);
    expect(declarationSchema.safeParse({ ...decl, status: "query", declarationNumber: "1", queryDetails: "HS code" }).success).toBe(true);
  });
  const permit = {
    id: "", shipmentId: UUID, permitType: "fda", description: "", issuingAgency: "", permitNumber: "", status: "required",
    appliedOn: "", issuedOn: "", expiresOn: "", documentId: "", notes: "",
  };
  it("permits: other needs a description, expiry after issue", () => {
    expect(permitSchema.safeParse(permit).success).toBe(true);
    expect(permitSchema.safeParse({ ...permit, permitType: "other" }).success).toBe(false);
    expect(permitSchema.safeParse({ ...permit, issuedOn: "2026-12-10", expiresOn: "2026-12-01" }).success).toBe(false);
  });
});

describe("list helpers", () => {
  it("parses filters", () => {
    expect(parseComplianceParams({ stage: "action_needed", direction: "export", q: "CFG, (x)" })).toEqual({
      q: "CFG x",
      group: "action_needed",
      direction: "export",
    });
    expect(parseComplianceParams({ stage: "bogus" }).group).toBeNull();
    expect(complianceHref({ group: "released" })).toBe("/compliance?stage=released");
  });
  it("groups stages", () => {
    expect(groupOf("duty_paid")).toBe("with_customs");
    expect(groupOf("gated_out")).toBe("done");
  });
  it("flags permits that need attention", () => {
    const today = "2026-12-09";
    expect(permitNeedsAttention({ status: "required", expires_on: null }, today)).toBe(true);
    expect(permitNeedsAttention({ status: "approved", expires_on: "2026-12-20" }, today)).toBe(true);
    expect(permitNeedsAttention({ status: "approved", expires_on: "2027-03-01" }, today)).toBe(false);
    expect(permitNeedsAttention({ status: "not_required", expires_on: null }, today)).toBe(false);
  });
});
