import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { lineOperatorName, mpsDateTime, parseMpsBerthingSchedule } from "./mps-berthing";

const fixture = (name: string) => readFileSync(join(process.cwd(), "src", "features", "vessels", "__fixtures__", name), "utf8");
const migration = readFileSync(join(process.cwd(), "supabase", "migrations", "20261209150000_mps_berthing_import.sql"), "utf8");

describe("MPS berthing schedule reader (real reports)", () => {
  const dec8 = parseMpsBerthingSchedule(fixture("mps-t3-08122026.txt"));

  it("reads every vessel line of the 8 Dec report", () => {
    expect(dec8.issues).toEqual([]);
    expect(dec8.rows).toHaveLength(33);
    expect(dec8.rows.filter((r) => r.status === "ALONGSIDE")).toHaveLength(4);
    expect(dec8.rows.filter((r) => r.status === "ANCHORAGE")).toHaveLength(12);
    expect(dec8.rows.filter((r) => r.status === "ESTIMATED")).toHaveLength(17);
  });

  it("uses the print time in the footer as the report date", () => {
    expect(dec8.generatedAt).toBe("2026-12-08T16:02:00.000Z");
  });

  it("maps every column of a row", () => {
    expect(dec8.rows[0]).toEqual({
      vesselName: "MH PERSEUS",
      lineCode: "COS",
      berth: "Berth 19",
      loa: 272,
      voyageIn: "101W",
      voyageOut: "101E",
      draft: 14.9,
      service: "WAX3",
      etaAta: "2026-12-05T13:55:00.000Z",
      etbAtb: "2026-12-08T05:18:00.000Z",
      bookingCutoff: "2026-12-01T05:59:00.000Z",
      gateCloses: "2026-12-07T05:59:00.000Z",
      etd: "2026-12-09T09:10:00.000Z",
      status: "ALONGSIDE",
    });
  });

  it("normalises berths and handles missing drafts, odd voyages and multi-word names", () => {
    const cameroun = dec8.rows.find((r) => r.vesselName === "MAERSK CAMEROUN")!;
    expect(cameroun.berth).toBe("Berth 17"); // printed "Berth17"
    const kota = dec8.rows.find((r) => r.vesselName === "KOTA SYDNEY")!;
    expect(kota.draft).toBeNull();
    expect(kota.service).toBe("SWS");
    const kribi = dec8.rows.find((r) => r.vesselName === "CMA CGM KRIBI")!;
    expect([kribi.voyageIn, kribi.voyageOut]).toEqual(["0MSOHE1MA", "0MSOHE1MA"]);
    expect(dec8.rows.find((r) => r.vesselName === "VELA")?.lineCode).toBe("GSL"); // page 2
  });

  it("keeps blank booking cut-off / gate closing as null (2 Dec report)", () => {
    const dec2 = parseMpsBerthingSchedule(fixture("mps-t3-02122026.txt"));
    expect(dec2.issues).toEqual([]);
    expect(dec2.rows).toHaveLength(35);
    expect(dec2.generatedAt).toBe("2026-12-02T16:48:00.000Z");
    const kota = dec2.rows.find((r) => r.vesselName === "KOTA SYDNEY")!;
    expect(kota.bookingCutoff).toBeNull();
    expect(kota.gateCloses).toBeNull();
    expect(kota.etd).toBe("2026-12-10T03:40:00.000Z");
  });
});

describe("edge cases", () => {
  const header = [
    "                                       BOOKING                     ",
    "  VESSEL   LINE OP.  BERTH  LOA  VOY. IN  VOY. OUT  DRAFT  SERVICE  ETA / ATA  ETB / ATB  GATE CLOSES  ETD  STATUS",
    "                                       CUTOFF                      ",
  ].join("\n");

  it("reports rows it cannot read instead of guessing", () => {
    const r = parseMpsBerthingSchedule(`${header}\n  SOME SHIP   MAE   Dock 4  100.00  1A  1B   W1   01/12/26 1000   02/12/26 1000   03/12/26 1000   ESTIMATED\n`);
    expect(r.rows).toEqual([]);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]!.message).toBe("Row layout not recognised");
  });

  it("rejects impossible dates", () => {
    expect(mpsDateTime("31/02/26", "1000")).toBeNull();
    expect(mpsDateTime("01/13/26", "1000")).toBeNull();
    expect(mpsDateTime("01/12/26", "2460")).toBeNull();
    expect(mpsDateTime("01/12/26", "2359")).toBe("2026-12-01T23:59:00.000Z");
  });

  it("returns no date and no rows for unrelated text", () => {
    expect(parseMpsBerthingSchedule("Hello\nworld")).toEqual({ generatedAt: null, rows: [], issues: [] });
  });

  it("names common line operators and keeps unknown codes", () => {
    expect(lineOperatorName("MAE")).toBe("Maersk");
    expect(lineOperatorName("HLC")).toBe("Hapag-Lloyd");
    expect(lineOperatorName("XYZ")).toBe("XYZ");
  });

  it("berthing statuses match the database", () => {
    const m = /berthing_status in \(([^)]*)\)/.exec(migration);
    expect([...m![1]!.matchAll(/'([^']+)'/g)].map((x) => x[1])).toEqual(["estimated", "anchorage", "alongside", "other"]);
  });
});
