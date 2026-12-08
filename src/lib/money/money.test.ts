import { describe, expect, it } from "vitest";

import {
  addMoney,
  convert,
  formatMoney,
  fromMinor,
  isCurrency,
  percentOf,
  subtractMoney,
  toMinor,
} from "./index";

describe("currency support", () => {
  it("accepts only GHS and USD", () => {
    expect(isCurrency("GHS")).toBe(true);
    expect(isCurrency("USD")).toBe(true);
    expect(isCurrency("EUR")).toBe(false);
    expect(isCurrency("CNY")).toBe(false);
  });
});

describe("minor unit conversion", () => {
  it("parses and formats without float error", () => {
    expect(toMinor("0.10")).toBe(10n);
    expect(toMinor("1250.5")).toBe(125050n);
    expect(toMinor("-3.07")).toBe(-307n);
    expect(fromMinor(125050n)).toBe("1250.50");
    expect(fromMinor(-5n)).toBe("-0.05");
  });
  it("rejects more than 2 decimals and junk", () => {
    expect(() => toMinor("1.234")).toThrow(RangeError);
    expect(() => toMinor("abc")).toThrow(RangeError);
    expect(() => toMinor("")).toThrow(RangeError);
  });
});

describe("arithmetic", () => {
  it("0.1 + 0.2 is exactly 0.30", () => {
    expect(addMoney("0.10", "0.20")).toBe("0.30");
  });
  it("subtracts", () => {
    expect(subtractMoney("100.00", "100.01")).toBe("-0.01");
  });
  it("applies percentages with half-up rounding", () => {
    expect(percentOf("100.00", "15")).toBe("15.00");
    expect(percentOf("0.10", "2.5")).toBe("0.00"); // 0.0025 → 0.00
    expect(percentOf("0.30", "5")).toBe("0.02"); // 0.015 → 0.02
    expect(percentOf("1000.00", "2.5")).toBe("25.00");
  });
});

describe("conversion", () => {
  it("converts USD→GHS and back using the captured rate", () => {
    expect(convert("100.00", "USD", "GHS", "15.5")).toBe("1550.00");
    expect(convert("1550.00", "GHS", "USD", "15.5")).toBe("100.00");
  });
  it("is identity for same currency", () => {
    expect(convert("12.30", "GHS", "GHS", "15")).toBe("12.30");
  });
  it("rejects a non-positive rate", () => {
    expect(() => convert("1.00", "USD", "GHS", "0")).toThrow(RangeError);
  });
});

describe("formatting", () => {
  it("formats display strings", () => {
    expect(formatMoney("1250.5", "USD")).toContain("1,250.50");
    expect(formatMoney("-5.00", "GHS")).toMatch(/^-/);
  });
});
