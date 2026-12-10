import { describe, expect, it } from "vitest";

import { containerListFileName, containerSummary, renderContainerListPdf, type ContainerListData } from "./container-list";

const data: ContainerListData = {
  reference: "CFG-EXP-2026-00012",
  direction: "export",
  client: "Asante Cocoa Ltd",
  commodity: "Cocoa beans",
  bookingReference: "BKG-778",
  billOfLading: "MEDU1400001",
  shippingLine: "MSC",
  vessel: "MSC ACCRA / 245W",
  portOfLoading: "Tema",
  portOfDischarge: "Rotterdam",
  etd: "2026-12-14",
  eta: null,
  containers: [
    { number: "MSCU1234566", sizeType: "40HC", seal: "SL 0099", lastEvent: "empty_collected", lastEventAt: "2026-12-10T09:00:00Z", location: "Tema depot" },
    { number: "MAEU7654320", sizeType: "20GP", seal: null, lastEvent: null, lastEventAt: null, location: null },
    { number: "CSQU3054383", sizeType: "40HC", seal: "SL 0100", lastEvent: "gate_in", lastEventAt: "2026-12-11T09:00:00Z", location: null },
  ],
  generatedAt: new Date("2026-12-11T10:00:00Z"),
};
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

describe("container list", () => {
  it("summarises containers by size with TEU", () => {
    expect(containerSummary(data.containers)).toBe("2 x 40HC, 1 x 20GP (5 TEU)");
    expect(containerSummary([])).toBe("No containers recorded yet");
  });

  it("renders every container, the booking and the B/L", () => {
    const pdf = text(renderContainerListPdf(data, { name: "Pincale Bridge", address: "Tema" }));
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf).toContain("CONTAINER LIST");
    for (const c of data.containers) expect(pdf).toContain(c.number);
    expect(pdf).toContain("SL 0099");
    expect(pdf).toContain("MEDU1400001");
    expect(pdf).toContain("BKG-778");
    expect(pdf).toContain("Empty container collected");
    expect(pdf).not.toMatch(/GHS|USD/);
  });

  it("names the file after the reference", () => {
    expect(containerListFileName("CFG-EXP-2026-00012")).toBe("CFG-EXP-2026-00012-containers.pdf");
  });
});
