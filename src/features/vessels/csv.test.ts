import { describe, expect, it } from "vitest";

import { SCHEDULE_CSV_TEMPLATE, mapScheduleCsv, parseCsv, parseScheduleDate } from "./csv";
import { ProviderNotConfiguredError, SCHEDULE_PROVIDERS, getProvider } from "./providers";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF, BOM and blank lines", () => {
    const text = '﻿a,b,c\r\n"x, y","say ""hi""",3\r\n\r\nlast,,\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["x, y", 'say "hi"', "3"],
      ["last", "", ""],
    ]);
  });
});

describe("parseScheduleDate", () => {
  it.each([
    ["2026-12-20", "2026-12-20T00:00:00.000Z"],
    ["2026-12-20 06:30", "2026-12-20T06:30:00.000Z"],
    ["2026-12-20T06:30:00Z", "2026-12-20T06:30:00.000Z"],
    ["2026-12-20T06:30:00+01:00", "2026-12-20T05:30:00.000Z"],
    ["20/12/2026 06:30", "2026-12-20T06:30:00.000Z"],
  ])("parses %s", (raw, iso) => {
    expect(parseScheduleDate(raw)).toBe(iso);
  });
  it("returns null for empty and 'invalid' for nonsense", () => {
    expect(parseScheduleDate("")).toBeNull();
    expect(parseScheduleDate("next week")).toBe("invalid");
    expect(parseScheduleDate("31/02/2026")).toBe("invalid");
  });
});

describe("mapScheduleCsv", () => {
  it("accepts the published template", () => {
    const r = mapScheduleCsv(SCHEDULE_CSV_TEMPLATE);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ vessel_name: "MAERSK TEMA", voyage_number: "612W", port: "Tema", eta: "2026-12-20T06:00:00.000Z" });
  });

  it("maps header aliases and reports unknown columns", () => {
    const r = mapScheduleCsv("Vessel,Voyage No,Port,ETA,Remarks\nMSC Accra,24E,Takoradi,2026-12-22 08:00,hello\n");
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ vessel_name: "MSC Accra", voyage_number: "24E", port: "Takoradi" });
    expect(r.unknownHeaders).toEqual(["Remarks"]);
  });

  it("reports row errors with line numbers (all-or-nothing import)", () => {
    const r = mapScheduleCsv(
      "vessel_name,voyage_number,port,imo_number,eta,etd\nGood Ship,1,Tema,,2026-12-20,2026-12-21\nBad,,Tema,1234568,soon,\nBackwards,2,Tema,,2026-12-21,2026-12-20\n",
    );
    expect(r.rows).toHaveLength(1);
    expect(r.errors.map((e) => e.line)).toEqual([3, 4]);
    expect(r.errors[0]!.message).toMatch(/voyage is required/);
    expect(r.errors[0]!.message).toMatch(/IMO number is not valid/);
    expect(r.errors[0]!.message).toMatch(/ETA is not a valid date/);
    expect(r.errors[1]!.message).toMatch(/ETD is before ETA/);
  });

  it("requires the key columns", () => {
    expect(mapScheduleCsv("vessel_name,port\nX,Tema\n").errors[0]!.message).toMatch(/voyage_number/);
    expect(mapScheduleCsv("").errors[0]!.message).toMatch(/empty/);
  });
});

describe("schedule providers (no invented integrations)", () => {
  it("only manual, CSV and the MPS schedule emails the company receives are available", () => {
    expect(SCHEDULE_PROVIDERS.filter((p) => p.status === "available").map((p) => p.id)).toEqual(["manual", "csv_import", "mps_email"]);
  });

  it("MPS Ghana and ICUMS are declared but refuse to run until configured", async () => {
    for (const id of ["mps_ghana", "icums"] as const) {
      const p = getProvider(id);
      expect(p.status).toBe("not_configured");
      await expect(p.fetchSchedules!({})).rejects.toBeInstanceOf(ProviderNotConfiguredError);
    }
  });

  it("contains no hard-coded endpoints", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(process.cwd(), "src", "features", "vessels", "providers", "index.ts"), "utf8");
    expect(src).not.toMatch(/https?:\/\//);
  });
});
