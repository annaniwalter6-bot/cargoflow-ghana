import { describe, expect, it } from "vitest";

import { depotEntrySchema, vgmWeight } from "./schemas";
import { depotHref, parseDepotParams, teuOf } from "./list-params";

const SHIP = "59000000-0000-4000-8000-0000000000e1";

describe("depot entry", () => {
  it("normalises and checks the container number", () => {
    const ok = depotEntrySchema.safeParse({ shipmentId: SHIP, containerNumber: " mscu 123456-6 ", sizeType: "40HC", sealNumber: "", eventType: "empty_collected", location: "", notes: "" });
    expect(ok.success && ok.data.containerNumber).toBe("MSCU1234566");
    const bad = depotEntrySchema.safeParse({ shipmentId: SHIP, containerNumber: "MSCU1234567", sizeType: "40HC", sealNumber: "", eventType: "", location: "", notes: "" });
    expect(bad.success).toBe(false);
  });

  it("only offers depot movements", () => {
    const loaded = depotEntrySchema.safeParse({ shipmentId: SHIP, containerNumber: "MSCU1234566", sizeType: "40HC", sealNumber: "", eventType: "loaded", location: "", notes: "" });
    expect(loaded.success).toBe(false);
    const none = depotEntrySchema.safeParse({ shipmentId: SHIP, containerNumber: "MSCU1234566", sizeType: "20GP", sealNumber: "", eventType: "", location: "", notes: "" });
    expect(none.success && none.data.eventType).toBe(null);
  });

  it("accepts realistic VGM weights only", () => {
    expect(vgmWeight.parse("27,450.5")).toBe("27450.5");
    expect(vgmWeight.parse("")).toBe(null);
    expect(vgmWeight.safeParse("70000").success).toBe(false);
    expect(vgmWeight.safeParse("0").success).toBe(false);
    expect(vgmWeight.safeParse("12.55").success).toBe(false);
  });

  it("defaults the depot list to exports and keeps the chosen case", () => {
    expect(parseDepotParams({})).toEqual({ q: "", direction: "export", caseId: "" });
    expect(parseDepotParams({ direction: "all", case: SHIP })).toEqual({ q: "", direction: "", caseId: SHIP });
    expect(parseDepotParams({ case: "not-a-uuid" }).caseId).toBe("");
    expect(depotHref({ direction: "export" })).toBe("/depot");
    expect(depotHref({ direction: "", q: "cocoa" })).toBe("/depot?q=cocoa&direction=all");
  });

  it("counts TEU", () => {
    expect(teuOf("20GP")).toBe(1);
    expect(teuOf("40HC")).toBe(2);
    expect(teuOf("45HC")).toBe(2);
  });
});
