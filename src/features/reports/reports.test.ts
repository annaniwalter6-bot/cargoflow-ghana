import { describe, expect, it } from "vitest";

import { monthsBetween, parseSeason, seasonHref, seasonRange } from "./period";
import { renderShipmentReportPdf, shipmentReportFileName, type ShipmentReportData } from "./shipment-report";

const TODAY = "2026-12-10";

describe("season periods", () => {
  it("defaults to this year", () => {
    expect(parseSeason({}, TODAY)).toEqual({ preset: "this_year", from: "2026-01-01", to: "2026-12-31" });
  });
  it("knows last year and this quarter", () => {
    expect(seasonRange("last_year", TODAY)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(seasonRange("this_quarter", TODAY)).toEqual({ from: "2026-10-01", to: "2026-12-31" });
  });
  it("accepts a custom season (e.g. the cocoa main crop) and fixes reversed dates", () => {
    expect(parseSeason({ season: "custom", from: "2027-03-31", to: "2026-10-01" }, TODAY)).toEqual({ preset: "custom", from: "2026-10-01", to: "2027-03-31" });
    expect(parseSeason({ season: "custom", from: "2026-02-30", to: "2026-03-01" }, TODAY).preset).toBe("this_year");
  });
  it("builds links", () => {
    expect(seasonHref({ preset: "this_year" })).toBe("/reports");
    expect(seasonHref({ preset: "custom", from: "2026-10-01", to: "2027-03-31" })).toBe("/reports?season=custom&from=2026-10-01&to=2027-03-31");
  });
  it("lists every month of the season", () => {
    expect(monthsBetween("2026-10-15", "2027-01-02")).toEqual(["2026-10", "2026-11", "2026-12", "2027-01"]);
    expect(monthsBetween("2026-01-01", "2026-01-31")).toEqual(["2026-01"]);
  });
});

describe("shipment report PDF", () => {
  const base: ShipmentReportData = {
    reference: "CFG-EXP-2026-00012",
    direction: "Export",
    loadType: "FCL (full container)",
    status: "In progress",
    client: "Asante Cocoa Ltd",
    commodity: "Cocoa beans",
    bookingReference: "MSK123",
    shippingLine: "Maersk",
    billOfLading: null,
    vessel: "MAERSK ACCRA / 245W",
    portOfLoading: "Tema",
    portOfDischarge: "Rotterdam",
    etd: "2026-12-14",
    eta: null,
    ata: null,
    owner: "Ama Mensah",
    openedAt: "2026-12-01T10:00:00Z",
    completedAt: null,
    containers: [{ number: "MSCU1234566", sizeType: "40HC", seal: "SL 0099", lastEvent: "Empty container collected", vgm: "Verified · 27,450.5 kg" }],
    milestones: [{ name: "Booking confirmed", status: "Completed", completedAt: "2026-12-01T10:00:00Z" }],
    customs: { declaration: null, status: null, releasedOn: null, stage: "Not declared" },
    paperwork: [{ label: "Shipping instruction sent", date: "2026-12-09" }],
    parties: [{ role: "Shipper", name: "Asante Cocoa Ltd" }],
    generatedBy: "Kofi",
    generatedAt: new Date("2026-12-10T09:00:00Z"),
  };
  const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

  it("renders a PDF without financials for operations", () => {
    const pdf = text(renderShipmentReportPdf(base, { name: "Pincale Bridge" }));
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf).toContain("CFG-EXP-2026-00012");
    expect(pdf).toContain("MSCU1234566");
    expect(pdf).not.toContain("FINANCIAL SUMMARY");
  });

  it("adds the financial summary for finance roles", () => {
    const pdf = text(
      renderShipmentReportPdf(
        {
          ...base,
          financials: {
            revenue: 1000, cost: 400, margin: 600, marginPct: 60, invoiced: 1150, outstanding: 0, disbursementsPaid: 250, disbursementsInvoiced: 250,
            invoices: [{ number: "INV-2026-00001", date: "2026-12-09", currency: "GHS", total: 1150, balance: 0, status: "Paid" }],
            expenses: [{ number: "EXPN-2026-00001", date: "2026-12-09", category: "Haulage", description: "Truck to Tema", amountBase: 400 }],
          },
        },
        { name: "Pincale Bridge" },
      ),
    );
    expect(pdf).toContain("FINANCIAL SUMMARY");
    expect(pdf).toContain("GHS 600.00");
    expect(pdf).toContain("60%");
  });

  it("names the file after the reference", () => {
    expect(shipmentReportFileName("CFG-EXP-2026-00012")).toBe("CFG-EXP-2026-00012-report.pdf");
  });
});
