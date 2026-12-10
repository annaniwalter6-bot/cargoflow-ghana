import { describe, expect, it } from "vitest";

import { nextPaperworkStep, vgmSummary } from "./constants";
import { paperworkSchema, vgmSchema } from "./schemas";

const IDS = { shipmentId: "59000000-0000-4000-8000-0000000000e1", shipmentContainerId: "59000000-0000-4000-8000-0000000000c1" };
const base = { ...IDS, id: "", grossMassKg: "", method: "", weighbridgeTicket: "", weighedOn: "", signatoryName: "", status: "draft", submittedOn: "", rejectionReason: "", notes: "" };

describe("VGM form rules", () => {
  it("allows a draft without details", () => {
    expect(vgmSchema.safeParse(base).success).toBe(true);
  });
  it("needs weight, method and signatory to submit", () => {
    expect(vgmSchema.safeParse({ ...base, status: "submitted" }).success).toBe(false);
    expect(vgmSchema.safeParse({ ...base, status: "submitted", grossMassKg: "27450", method: "method_1" }).success).toBe(false);
    expect(vgmSchema.safeParse({ ...base, status: "submitted", grossMassKg: "27450", method: "method_1", signatoryName: "Ama Mensah" }).success).toBe(true);
  });
  it("needs a reason for a rejection", () => {
    expect(vgmSchema.safeParse({ ...base, status: "rejected" }).success).toBe(false);
    expect(vgmSchema.safeParse({ ...base, status: "rejected", rejectionReason: "Weight differs from booking" }).success).toBe(true);
  });
});

describe("shipping-line paperwork", () => {
  const p = { shipmentId: IDS.shipmentId, siSubmittedOn: "", siReference: "", draftBlReceivedOn: "", draftBlApprovedOn: "", blIssuedOn: "", blReleaseType: "", notes: "" };
  it("refuses approval before the draft arrives", () => {
    expect(paperworkSchema.safeParse({ ...p, draftBlReceivedOn: "2026-12-10", draftBlApprovedOn: "2026-12-09" }).success).toBe(false);
    expect(paperworkSchema.safeParse({ ...p, draftBlReceivedOn: "2026-12-10", draftBlApprovedOn: "2026-12-10" }).success).toBe(true);
  });
  it("names the next open step", () => {
    expect(nextPaperworkStep(null)).toBe("Shipping instruction sent");
    expect(nextPaperworkStep({ si_submitted_on: "2026-12-09", draft_bl_received_on: "2026-12-10" })).toBe("Draft B/L approved");
    expect(nextPaperworkStep({ si_submitted_on: "x", draft_bl_received_on: "x", draft_bl_approved_on: "x", bl_issued_on: "x" })).toBe(null);
  });
  it("summarises VGMs per case", () => {
    expect(vgmSummary(3, ["accepted", "submitted", "rejected"])).toEqual({ verified: 1, total: 3, problem: 1, label: "1/3 verified" });
    expect(vgmSummary(0, []).label).toBe("No containers");
  });
});
