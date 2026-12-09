import { describe, expect, it } from "vitest";

import { PdfDocument, textWidth, toWinAnsi, wrapText } from "./simple-pdf";

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join("");

describe("simple PDF writer", () => {
  it("writes a structurally valid PDF with exact xref offsets", () => {
    const doc = new PdfDocument("Test");
    doc.text(48, 48, "Hello (world) \\ test", { font: "bold" });
    doc.addPage();
    doc.text(48, 48, "Second page");
    const out = latin1(doc.toBytes());

    expect(out.startsWith("%PDF-1.4\n")).toBe(true);
    expect(out.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(out).toContain("/Count 2");
    // Parentheses and backslashes are escaped inside string literals.
    expect(out).toContain("(Hello \\(world\\) \\\\ test) Tj");

    const startxref = Number(/startxref\n(\d+)\n/.exec(out)![1]);
    expect(out.slice(startxref, startxref + 4)).toBe("xref");
    const entries = [...out.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entries.length).toBe(9); // catalog, pages, 2 fonts, info, 2 × (page + content)
    entries.forEach((offset, i) => expect(out.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it("declares stream lengths that match their content", () => {
    const doc = new PdfDocument("Len");
    doc.text(10, 10, "Amount 1,500.00", { align: "right" });
    doc.line(0, 0, 100, 100);
    const out = latin1(doc.toBytes());
    const m = /<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(out)!;
    expect(m[2]!.length).toBe(Number(m[1]));
  });

  it("maps text to WinAnsi", () => {
    expect(toWinAnsi("Côte d’Ivoire – ₵100…")).toBe("Côte d'Ivoire - GHS100...");
    expect(toWinAnsi("日本")).toBe("??");
  });

  it("measures and wraps text with the Helvetica metrics", () => {
    expect(textWidth("0123456789", 10)).toBeCloseTo(55.6);
    expect(textWidth("W", 10, "bold")).toBeCloseTo(9.44);
    const lines = wrapText("Customs clearance and documentation at Tema port for container MSKU1234565", 120, 9);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 9)).toBeLessThanOrEqual(120);
    expect(wrapText("x".repeat(200), 50, 9).every((l) => textWidth(l, 9) <= 50)).toBe(true);
  });
});
