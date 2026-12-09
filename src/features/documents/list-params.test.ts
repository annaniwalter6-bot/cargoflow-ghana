import { describe, expect, it } from "vitest";

import { documentListHref, documentSearchFilter, formatFileSize, parseDocumentListParams, periodStart } from "./list-params";

describe("parseDocumentListParams", () => {
  it("defaults to everything", () => {
    expect(parseDocumentListParams({})).toEqual({ q: "", type: null, period: "all", direction: null });
  });

  it("accepts known values only", () => {
    expect(parseDocumentListParams({ type: "bill_of_lading", when: "7d", direction: "import" })).toMatchObject({
      type: "bill_of_lading",
      period: "7d",
      direction: "import",
    });
    expect(parseDocumentListParams({ type: "passport", when: "1y", direction: "both" })).toMatchObject({
      type: null,
      period: "all",
      direction: null,
    });
  });

  it("strips PostgREST and LIKE metacharacters from the search", () => {
    expect(parseDocumentListParams({ q: 'B/L, 123) "x" %_*' }).q).toBe("B/L 123 x");
  });
});

describe("documentSearchFilter", () => {
  it("is empty without a search", () => {
    expect(documentSearchFilter("", ["a"])).toBeNull();
  });

  it("searches title and file name, plus matched shipments", () => {
    expect(documentSearchFilter("maersk", [])).toBe('title.ilike."%maersk%",file_name.ilike."%maersk%"');
    expect(documentSearchFilter("cfg", ["id1", "id2"])).toBe('title.ilike."%cfg%",file_name.ilike."%cfg%",shipment_id.in.(id1,id2)');
  });
});

describe("helpers", () => {
  it("builds links that keep only active filters", () => {
    expect(documentListHref({})).toBe("/documents");
    expect(documentListHref({ q: "bl", type: "permit", period: "30d", direction: "export" })).toBe(
      "/documents?q=bl&type=permit&when=30d&direction=export",
    );
    expect(documentListHref({ period: "all" })).toBe("/documents");
  });

  it("computes the period start", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(periodStart("all", now)).toBeNull();
    expect(periodStart("7d", now)).toBe("2026-12-02T12:00:00.000Z");
  });

  it("formats file sizes", () => {
    expect(formatFileSize(100)).toBe("1 KB");
    expect(formatFileSize(250 * 1024)).toBe("250 KB");
    expect(formatFileSize(3.5 * 1024 * 1024)).toBe("3.5 MB");
  });
});
