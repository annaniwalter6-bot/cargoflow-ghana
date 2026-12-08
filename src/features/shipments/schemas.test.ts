import { describe, expect, it } from "vitest";

import {
  containerEventSchema,
  createShipmentSchema,
  ghanaLocalToIso,
  linkContainerSchema,
  parseShipmentListParams,
  sanitizeSearch,
  shipmentListHref,
  statusChangeSchema,
  toShipmentColumns,
  updateShipmentSchema,
} from "./schemas";
import { isValidContainerNumber, isValidImoNumber, normalizeContainerNumber } from "./validators";

const CLIENT = "3f1c2a4b-1111-4222-8333-444455556666";
const blank = {
  clientId: CLIENT, loadType: "fcl", priority: "normal", bookingReference: "", commodity: "Frozen fish", quantity: "",
  quantityUnit: "", grossWeightKg: "", volumeCbm: "", shippingLineId: "", vesselScheduleId: "", vesselName: "", voyageNumber: "",
  portOfLoading: "", portOfDischarge: "", finalDestination: "", shipmentDate: "", etd: "", eta: "", ata: "", incoterm: "",
  billOfLadingNo: "", assignedTo: "", internalNotes: "",
};

describe("ISO 6346 container numbers", () => {
  it.each(["CSQU3054383", "MSCU1234566", "MAEU7654320", "TGHU1000018"])("accepts %s", (n) => {
    expect(isValidContainerNumber(n)).toBe(true);
  });
  it.each(["CSQU3054384", "CSQX3054383", "CSQU305438", "1SQU3054383", ""])("rejects %j", (n) => {
    expect(isValidContainerNumber(n)).toBe(false);
  });
  it("normalises spacing, dashes and case", () => {
    expect(normalizeContainerNumber(" csqu 305438-3 ")).toBe("CSQU3054383");
  });
});

describe("IMO numbers", () => {
  it("validates the check digit", () => {
    expect(isValidImoNumber("9074729")).toBe(true);
    expect(isValidImoNumber("IMO 9074729")).toBe(true);
    expect(isValidImoNumber("9074728")).toBe(false);
    expect(isValidImoNumber("123456")).toBe(false);
  });
});

describe("shipment form schemas", () => {
  it("accepts a minimal import booking and maps empty fields to null", () => {
    const v = createShipmentSchema.parse({ ...blank, direction: "import" });
    expect(v.direction).toBe("import");
    const cols = toShipmentColumns(v);
    expect(cols.booking_reference).toBeNull();
    expect(cols.gross_weight_kg).toBeNull();
    expect(cols.commodity).toBe("Frozen fish");
    expect(cols).not.toHaveProperty("reference");
    expect(cols).not.toHaveProperty("status");
    expect(cols).not.toHaveProperty("company_id");
  });

  it("parses all the owner's required fields", () => {
    const v = updateShipmentSchema.parse({
      ...blank, bookingReference: "MAEU123", quantity: "12", quantityUnit: "pallets", grossWeightKg: "4500.5",
      shippingLineId: CLIENT, vesselName: "MSC TEMA", voyageNumber: "24E", portOfLoading: "Antwerp", portOfDischarge: "Tema",
      finalDestination: "Kumasi", shipmentDate: "2026-12-01", assignedTo: CLIENT, priority: "urgent",
    });
    expect(toShipmentColumns(v)).toMatchObject({
      booking_reference: "MAEU123", quantity: 12, quantity_unit: "pallets", gross_weight_kg: 4500.5, final_destination: "Kumasi",
      shipment_date: "2026-12-01", priority: "urgent",
    });
  });

  it.each([
    ["clientId", "not-a-uuid"],
    ["commodity", "x"],
    ["loadType", "breakbulk"],
    ["priority", "asap"],
    ["quantity", "1.5"],
    ["quantityUnit", "tonnes"],
    ["grossWeightKg", "-3"],
    ["shipmentDate", "2026-13-40"],
    ["incoterm", "XYZ"],
  ])("rejects an invalid %s", (field, value) => {
    const r = updateShipmentSchema.safeParse({ ...blank, [field]: value });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([field]);
  });

  it("rejects ETA before ETD and an unknown direction", () => {
    expect(updateShipmentSchema.safeParse({ ...blank, etd: "2026-12-10", eta: "2026-12-01" }).success).toBe(false);
    expect(createShipmentSchema.safeParse({ ...blank, direction: "transit" }).success).toBe(false);
  });
});

describe("status changes", () => {
  const base = { shipmentId: CLIENT, note: "" };
  it("requires a note to put on hold or cancel", () => {
    expect(statusChangeSchema.safeParse({ ...base, toStatus: "on_hold" }).success).toBe(false);
    expect(statusChangeSchema.safeParse({ ...base, toStatus: "cancelled" }).success).toBe(false);
    expect(statusChangeSchema.safeParse({ ...base, toStatus: "cancelled", note: "Client withdrew" }).success).toBe(true);
    expect(statusChangeSchema.safeParse({ ...base, toStatus: "in_progress" }).success).toBe(true);
  });
});

describe("containers", () => {
  it("normalises and validates the number when linking", () => {
    const v = linkContainerSchema.parse({
      shipmentId: CLIENT, containerNumber: "mscu 123456-6", sizeType: "40HC", shippingLineId: "", sealNumber: "S1",
      demurrageFreeDays: "7", detentionFreeDays: "",
    });
    expect(v.containerNumber).toBe("MSCU1234566");
    expect(v.demurrageFreeDays).toBe(7);
    expect(v.detentionFreeDays).toBeNull();
    expect(
      linkContainerSchema.safeParse({ ...v, containerNumber: "MSCU1234567", demurrageFreeDays: "", detentionFreeDays: "", shippingLineId: "", sealNumber: "" }).success,
    ).toBe(false);
  });

  it("validates movements", () => {
    const ok = containerEventSchema.safeParse({
      shipmentId: CLIENT, containerId: CLIENT, eventType: "gate_in", occurredAt: "2026-12-08T10:30", location: "", notes: "",
    });
    expect(ok.success).toBe(true);
    expect(containerEventSchema.safeParse({ shipmentId: CLIENT, containerId: CLIENT, eventType: "teleported", occurredAt: "2026-12-08T10:30", location: "", notes: "" }).success).toBe(false);
  });

  it("treats local times as GMT (Ghana)", () => {
    expect(ghanaLocalToIso("2026-12-08T10:30")).toBe("2026-12-08T10:30:00.000Z");
  });
});

describe("shipment list filters", () => {
  it("uses safe defaults and accepts valid filters", () => {
    expect(parseShipmentListParams({})).toMatchObject({ q: "", direction: "", status: "", sort: "created_at", dir: "desc", page: 1 });
    expect(parseShipmentListParams({ direction: "export", status: "active", priority: "urgent", client: CLIENT, sort: "eta", dir: "asc" })).toMatchObject({
      direction: "export", status: "active", priority: "urgent", clientId: CLIENT, sort: "eta", dir: "asc",
    });
  });

  it("ignores injected values", () => {
    expect(parseShipmentListParams({ direction: "x", status: "deleted", client: "1 or 1=1", sort: "company_id", page: "-1" })).toMatchObject({
      direction: "", status: "", clientId: "", sort: "created_at", page: 1,
    });
    expect(sanitizeSearch("CFG-IMP,status.eq.cancelled%")).toBe("CFG-IMP status.eq.cancelled");
  });

  it("builds stable links", () => {
    expect(shipmentListHref({ direction: "import", status: "active", page: 2 })).toBe("/shipments?direction=import&status=active&page=2");
    expect(shipmentListHref({})).toBe("/shipments");
  });
});
