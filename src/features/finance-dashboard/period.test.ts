import { describe, expect, it } from "vitest";

import { parsePeriod, periodHref, presetRange } from "./period";

describe("financial dashboard periods", () => {
  it("computes preset ranges in Ghana calendar dates", () => {
    expect(presetRange("this_month", "2026-12-09")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(presetRange("last_month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(presetRange("last_30_days", "2026-03-01")).toEqual({ from: "2026-01-31", to: "2026-03-01" });
    expect(presetRange("this_quarter", "2026-11-20")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(presetRange("this_year", "2026-12-09")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(presetRange("this_month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("parses custom ranges and falls back safely", () => {
    expect(parsePeriod({ period: "custom", from: "2026-12-31", to: "2026-11-01" }, "2026-12-09")).toEqual({ preset: "custom", from: "2026-11-01", to: "2026-12-31" });
    expect(parsePeriod({ period: "custom", from: "2026-02-30", to: "2026-03-01" }, "2026-12-09").preset).toBe("this_month");
    expect(parsePeriod({ period: "bogus" }, "2026-12-09")).toEqual({ preset: "this_month", from: "2026-12-01", to: "2026-12-31" });
    expect(parsePeriod({ period: "custom", from: "2000-01-01", to: "2026-12-31" }, "2026-12-09").to).toBe("2009-12-31");
  });

  it("builds links", () => {
    expect(periodHref({ preset: "this_month" })).toBe("/dashboard/finance");
    expect(periodHref({ preset: "this_year" })).toBe("/dashboard/finance?period=this_year");
    expect(periodHref({ preset: "custom", from: "2026-01-01", to: "2026-06-30" })).toBe("/dashboard/finance?period=custom&from=2026-01-01&to=2026-06-30");
  });
});
