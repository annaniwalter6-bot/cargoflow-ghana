import { describe, expect, it } from "vitest";

import { andOfOrs, departedFilter, notDepartedFilter, parseVesselListParams, searchGroup, vesselListHref, vesselWindow } from "./list-params";

const LINE = "e6000000-0000-0000-0000-0000000000a1";

describe("vessel list filters", () => {
  it("defaults to the current view with no filters", () => {
    expect(parseVesselListParams({})).toEqual({ q: "", port: "", view: "current", lineId: null, status: null, gateSoon: false });
  });

  it("reads valid values and ignores invalid ones", () => {
    const p = parseVesselListParams({ q: " maersk ", when: "in_port", line: LINE, status: "alongside", gate: "48h", port: "Tema" });
    expect(p).toEqual({ q: "maersk", port: "Tema", view: "in_port", lineId: LINE, status: "alongside", gateSoon: true });
    const bad = parseVesselListParams({ when: "tomorrow", line: "not-a-uuid", status: "sunk", gate: "yes" });
    expect(bad).toMatchObject({ view: "current", lineId: null, status: null, gateSoon: false });
  });

  it("strips characters that could break the database filter", () => {
    expect(parseVesselListParams({ q: "MSC,(x)*%" }).q).not.toMatch(/[,()*%]/);
  });

  it("builds shareable links (default view omitted)", () => {
    expect(vesselListHref({ view: "current" })).toBe("/vessels");
    expect(vesselListHref({ q: "MSC", view: "past", lineId: LINE, status: "anchorage", gateSoon: true })).toBe(
      `/vessels?q=MSC&when=past&line=${LINE}&status=anchorage&gate=48h`,
    );
  });

  it("treats a vessel as departed a day after its ETD (MPS never reports sailing times)", () => {
    const w = vesselWindow(new Date("2026-12-09T08:00:00Z"));
    expect(w.departedBefore).toBe("2026-12-08T08:00:00.000Z");
    expect(w.gateTo).toBe("2026-12-11T08:00:00.000Z");
    expect(notDepartedFilter(w.departedBefore)).toBe('etd.is.null,etd.gte."2026-12-08T08:00:00.000Z"');
    expect(departedFilter(w.departedBefore)).toBe('atd.not.is.null,etd.lt."2026-12-08T08:00:00.000Z"');
  });

  it("search also covers the voyage out and shipping lines whose name matched", () => {
    expect(searchGroup("", [LINE])).toBe("");
    const g = searchGroup("maersk", [LINE]);
    expect(g).toContain('vessel_name.ilike."%maersk%"');
    expect(g).toContain('voyage_out.ilike."%maersk%"');
    expect(g).toContain(`shipping_line_id.in.(${LINE})`);
  });

  it("ANDs several OR groups into one expression", () => {
    expect(andOfOrs([])).toBeNull();
    expect(andOfOrs(["", "a,b"])).toBe("a,b");
    expect(andOfOrs(["a,b", "c,d"])).toBe("and(or(a,b),or(c,d))");
  });
});
