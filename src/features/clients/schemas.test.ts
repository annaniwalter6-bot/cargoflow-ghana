import { describe, expect, it } from "vitest";

import { clientListHref, createClientSchema, parseClientListParams, sanitizeSearchTerm } from "./schemas";

const base = {
  clientCode: "",
  name: "Tema Agro Exports",
  clientType: "exporter",
  tin: "",
  email: "",
  phone: "",
  address: "",
  notes: "",
};

describe("createClientSchema", () => {
  it("turns empty optional fields into null", () => {
    expect(createClientSchema.parse(base)).toEqual({
      clientCode: null,
      name: "Tema Agro Exports",
      clientType: "exporter",
      clientKind: "company",
      tin: null,
      email: null,
      phone: null,
      address: null,
      notes: null,
    });
  });

  it("upper-cases client codes and normalises email", () => {
    const parsed = createClientSchema.parse({ ...base, clientCode: " tae-01 ", email: " Ops@TemaAgro.COM " });
    expect(parsed.clientCode).toBe("TAE-01");
    expect(parsed.email).toBe("ops@temaagro.com");
  });

  it.each([
    ["clientCode", "HAS SPACE"],
    ["clientCode", "x".repeat(31)],
    ["clientCode", "-LEADING"],
    ["name", "A"],
    ["clientType", "shipper"],
    ["email", "not-an-email"],
    ["phone", "call me"],
    ["tin", "1".repeat(41)],
    ["address", "a".repeat(501)],
    ["notes", "n".repeat(2001)],
  ])("rejects an invalid %s", (field, value) => {
    const result = createClientSchema.safeParse({ ...base, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([field]);
  });

  it("never accepts tenant or ownership fields from the form", () => {
    const parsed = createClientSchema.parse({ ...base, company_id: "attacker", created_by: "attacker" });
    expect(parsed).not.toHaveProperty("company_id");
    expect(parsed).not.toHaveProperty("created_by");
  });
});

describe("sanitizeSearchTerm", () => {
  it("strips PostgREST and LIKE metacharacters", () => {
    expect(sanitizeSearchTerm("acme,status.eq.inactive")).toBe("acme status.eq.inactive");
    expect(sanitizeSearchTerm('a(b)c"d\\e%f_g*h:i')).toBe("a b c d e f g h i");
  });

  it("collapses whitespace and caps the length", () => {
    expect(sanitizeSearchTerm("  tema   port  ")).toBe("tema port");
    expect(sanitizeSearchTerm("x".repeat(500))).toHaveLength(100);
  });
});

describe("parseClientListParams", () => {
  it("uses safe defaults", () => {
    expect(parseClientListParams({})).toEqual({ q: "", status: "", sort: "name", direction: "asc", page: 1 });
  });

  it("accepts valid values", () => {
    expect(parseClientListParams({ q: "tema", status: "inactive", sort: "created_at", dir: "desc", page: "3" })).toEqual({
      q: "tema",
      status: "inactive",
      sort: "created_at",
      direction: "desc",
      page: 3,
    });
  });

  it("ignores invalid or injected values", () => {
    expect(
      parseClientListParams({ status: "deleted", sort: "company_id", dir: "sideways", page: "-4", q: ["a,b", "c"] }),
    ).toEqual({ q: "a b", status: "", sort: "name", direction: "asc", page: 1 });
    expect(parseClientListParams({ page: "abc" }).page).toBe(1);
    expect(parseClientListParams({ page: "99999999" }).page).toBe(1);
  });
});

describe("clientListHref", () => {
  it("omits defaults and keeps active filters", () => {
    expect(clientListHref({})).toBe("/clients");
    expect(clientListHref({ q: "tema", status: "active", sort: "name", direction: "asc", page: 1 })).toBe(
      "/clients?q=tema&status=active",
    );
    expect(clientListHref({ sort: "created_at", direction: "desc", page: 2 })).toBe("/clients?sort=created_at&dir=desc&page=2");
  });
});
