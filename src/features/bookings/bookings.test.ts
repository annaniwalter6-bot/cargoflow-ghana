import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CONTAINER_SIZES, PARTY_ROLES, REQUEST_STATUSES, describeCargo, isOpenRequest } from "./constants";
import { acceptRequestSchema, bookingRequestSchema, declineRequestSchema, partySchema } from "./schemas";

const sql = readFileSync(join(process.cwd(), "supabase", "migrations", "20261209140000_booking_requests.sql"), "utf8");

/** Quoted values of the first `in (...)` list after the `column` definition line. */
function checkValues(column: string): string[] {
  const start = sql.search(new RegExp(`\\n\\s+${column}\\s`));
  if (start === -1) throw new Error(`no column ${column}`);
  const m = /in \(([^)]*)\)/.exec(sql.slice(start));
  if (!m) throw new Error(`no CHECK for ${column}`);
  return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}

describe("booking vocabulary mirrors the database", () => {
  it("statuses, container sizes, stakeholder roles", () => {
    expect(checkValues("status")).toEqual([...REQUEST_STATUSES]);
    expect(checkValues("container_size")).toEqual([...CONTAINER_SIZES]);
    expect(checkValues("role")).toEqual([...PARTY_ROLES]);
  });
  it("open statuses", () => {
    expect(isOpenRequest("submitted")).toBe(true);
    expect(isOpenRequest("in_review")).toBe(true);
    expect(isOpenRequest("accepted")).toBe(false);
  });
  it("describes cargo", () => {
    expect(describeCargo({ load_type: "fcl", container_count: 2, container_size: "40ft_hc", volume_cbm: null })).toBe("2 × 40 ft high cube");
    expect(describeCargo({ load_type: "lcl", container_count: null, container_size: null, volume_cbm: "3.500" })).toBe("LCL · 3.5 m³");
    expect(describeCargo({ load_type: "lcl", container_count: null, container_size: null, volume_cbm: null })).toBe("LCL");
  });
});

const base = {
  clientId: "c5000000-0000-0000-0000-0000000000a1",
  submissionId: "f5000000-0000-0000-0000-000000000001",
  direction: "export",
  loadType: "fcl",
  commodity: "Cocoa beans",
  containerSize: "40ft",
  containerCount: "2",
  grossWeightKg: "",
  volumeCbm: "",
  portOfLoading: "Tema",
  portOfDischarge: "Rotterdam",
  finalDestination: "",
  preferredDate: "",
  cargoAddress: "",
  notes: "",
};
const schema = bookingRequestSchema("2026-12-09");

describe("booking request form", () => {
  it("accepts a minimal FCL request and normalises blanks", () => {
    const r = schema.parse(base);
    expect(r.containerCount).toBe(2);
    expect(r.notes).toBeNull();
    expect(r.preferredDate).toBeNull();
  });
  it("requires a container count for FCL but not LCL", () => {
    expect(schema.safeParse({ ...base, containerCount: "" }).success).toBe(false);
    expect(schema.safeParse({ ...base, loadType: "lcl", containerCount: "", containerSize: "" }).success).toBe(true);
  });
  it("rejects past dates, missing ports and unknown sizes", () => {
    expect(schema.safeParse({ ...base, preferredDate: "2026-12-08" }).success).toBe(false);
    expect(schema.safeParse({ ...base, preferredDate: "2026-12-09" }).success).toBe(true);
    expect(schema.safeParse({ ...base, portOfLoading: " " }).success).toBe(false);
    expect(schema.safeParse({ ...base, containerSize: "60ft" }).success).toBe(false);
  });
});

describe("staff decisions", () => {
  it("accept needs only the request id", () => {
    const r = acceptRequestSchema.parse({ requestId: base.clientId, bookingReference: "", shippingLineId: "", assignedTo: "" });
    expect(r.bookingReference).toBeNull();
  });
  it("decline needs a reason", () => {
    expect(declineRequestSchema.safeParse({ requestId: base.clientId, reason: "no" }).success).toBe(false);
    expect(declineRequestSchema.safeParse({ requestId: base.clientId, reason: "No space" }).success).toBe(true);
  });
  it("stakeholder email is validated", () => {
    const p = { shipmentId: base.clientId, role: "haulier", name: "Kofi Haulage", contactPerson: "", phone: "", email: "", notes: "" };
    expect(partySchema.safeParse(p).success).toBe(true);
    expect(partySchema.safeParse({ ...p, email: "nope" }).success).toBe(false);
    expect(partySchema.safeParse({ ...p, role: "boss" }).success).toBe(false);
  });
});
