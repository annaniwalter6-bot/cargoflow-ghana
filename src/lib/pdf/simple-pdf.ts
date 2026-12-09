/**
 * Minimal, dependency-free PDF 1.4 writer for text documents (invoices).
 *
 * Uses the standard Helvetica / Helvetica-Bold fonts (no embedding) with
 * WinAnsi encoding, so only Latin-1 text is supported; other characters are
 * replaced with "?". Coordinates are PDF points with the origin at the
 * top-left of the page (converted internally). Content streams are not
 * compressed, which keeps output deterministic and easy to test.
 */

export type FontName = "regular" | "bold";
export type Rgb = readonly [number, number, number];

const A4 = { width: 595.28, height: 841.89 } as const;

// Advance widths (1/1000 em) for ASCII 32..126 from the Adobe core font metrics.
// prettier-ignore
const HELVETICA = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
// prettier-ignore
const HELVETICA_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

/** Maps a JS string to WinAnsi (Latin-1 subset) code points; unsupported characters become "?". */
export function toWinAnsi(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    if (code === 0x20b5) out += "GHS"; // cedi sign is not in WinAnsi
    else if (code === 0x2013 || code === 0x2014) out += "-";
    else if (code === 0x2018 || code === 0x2019) out += "'";
    else if (code === 0x201c || code === 0x201d) out += '"';
    else if (code === 0x2026) out += "...";
    else if (code === 0x00a0 || code === 0x202f) out += " ";
    else if (code === 0x09 || code === 0x0a) out += " ";
    else if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff)) out += ch;
    else out += "?";
  }
  return out;
}

export function textWidth(text: string, size: number, font: FontName = "regular"): number {
  const table = font === "bold" ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (const ch of toWinAnsi(text)) {
    const code = ch.charCodeAt(0);
    units += code >= 32 && code <= 126 ? table[code - 32]! : 556;
  }
  return (units * size) / 1000;
}

/** Greedy word wrap to `maxWidth`; long words are broken by character. */
export function wrapText(text: string, maxWidth: number, size: number, font: FontName = "regular"): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, font) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      let rest = word;
      while (textWidth(rest, size, font) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && textWidth(rest.slice(0, cut), size, font) > maxWidth) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

const escapePdfString = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const n = (v: number) => (Math.round(v * 100) / 100).toString();
const color = (c: Rgb) => c.map((v) => n(v)).join(" ");

export interface TextOptions {
  font?: FontName;
  size?: number;
  color?: Rgb;
  align?: "left" | "right" | "center";
}

export class PdfDocument {
  readonly width = A4.width;
  readonly height = A4.height;
  private pages: string[][] = [];
  private current: string[] = [];
  private title: string;

  constructor(title: string) {
    this.title = title;
    this.addPage();
  }

  get pageCount(): number {
    return this.pages.length;
  }

  /** Makes an existing page (0-based) the drawing target, e.g. to add footers after layout. */
  goToPage(index: number): void {
    const page = this.pages[index];
    if (!page) throw new RangeError(`No page ${index}`);
    this.current = page;
  }

  addPage(): void {
    this.current = [];
    this.pages.push(this.current);
  }

  text(x: number, y: number, value: string, opts: TextOptions = {}): void {
    const { font = "regular", size = 10, color: c = [0, 0, 0], align = "left" } = opts;
    const encoded = toWinAnsi(value);
    const w = textWidth(encoded, size, font);
    const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    const baseline = this.height - y - size; // y = top of the text box
    this.current.push(
      `BT ${color(c)} rg /${font === "bold" ? "F2" : "F1"} ${n(size)} Tf 1 0 0 1 ${n(left)} ${n(baseline)} Tm (${escapePdfString(encoded)}) Tj ET`,
    );
  }

  /** Large rotated text, e.g. a DRAFT watermark, centred on the page. */
  watermark(value: string, size = 96, c: Rgb = [0.92, 0.92, 0.92]): void {
    const encoded = toWinAnsi(value);
    const w = textWidth(encoded, size, "bold");
    const a = (35 * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const cx = this.width / 2 - (w / 2) * cos;
    const cy = this.height / 2 - (w / 2) * sin;
    this.current.push(`BT ${color(c)} rg /F2 ${n(size)} Tf ${n(cos)} ${n(sin)} ${n(-sin)} ${n(cos)} ${n(cx)} ${n(cy)} Tm (${escapePdfString(encoded)}) Tj ET`);
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.5, c: Rgb = [0.8, 0.8, 0.8]): void {
    this.current.push(`${color(c)} RG ${n(width)} w ${n(x1)} ${n(this.height - y1)} m ${n(x2)} ${n(this.height - y2)} l S`);
  }

  rect(x: number, y: number, w: number, h: number, fill: Rgb): void {
    this.current.push(`${color(fill)} rg ${n(x)} ${n(this.height - y - h)} ${n(w)} ${n(h)} re f`);
  }

  /** Serialises the document. Byte offsets in the xref table are exact (Latin-1, 1 byte per char). */
  toBytes(): Uint8Array {
    const objects: string[] = [];
    const pageCount = this.pages.length;
    // 1 catalog, 2 pages, 3 F1, 4 F2, 5 info, then (page, content) pairs.
    const pageIds = this.pages.map((_, i) => 6 + i * 2);
    objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objects[2] = `<< /Type /Pages /Count ${pageCount} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`;
    objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objects[5] = `<< /Title (${escapePdfString(toWinAnsi(this.title))}) /Producer (CargoFlow Ghana) >>`;
    this.pages.forEach((ops, i) => {
      const pageId = pageIds[i]!;
      const stream = ops.join("\n");
      objects[pageId] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(this.width)} ${n(this.height)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
      objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    });

    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
    const offsets: number[] = [];
    for (let id = 1; id < objects.length; id++) {
      offsets[id] = out.length;
      out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }
    const xref = out.length;
    out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < objects.length; id++) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
