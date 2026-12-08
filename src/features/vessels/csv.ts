/**
 * Minimal RFC 4180 CSV parsing and schedule-row mapping (no dependencies).
 * Excel (.xlsx) import is deferred (owner decision 2026-12-08): users can
 * "Save as CSV" from Excel until it is added.
 */
import { z } from "zod";

import { isValidImoNumber, normalizeImoNumber } from "@/features/shipments/validators";

/** Parses CSV text into rows of cells. Handles quotes, escaped quotes, CRLF and a BOM. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Accepted column headers (case/space/underscore-insensitive) → field. */
const HEADER_ALIASES: Record<string, keyof ScheduleCsvRow> = {
  vessel: "vessel_name",
  vesselname: "vessel_name",
  imo: "imo_number",
  imonumber: "imo_number",
  shippingline: "shipping_line",
  line: "shipping_line",
  carrier: "shipping_line",
  voyage: "voyage_number",
  voyagenumber: "voyage_number",
  voyageno: "voyage_number",
  port: "port",
  terminal: "terminal",
  eta: "eta",
  etd: "etd",
  ata: "ata",
  actualarrival: "ata",
  atd: "atd",
  actualdeparture: "atd",
  manifest: "manifest_reference",
  manifestreference: "manifest_reference",
  manifestref: "manifest_reference",
  sourcereference: "source_reference",
  reference: "source_reference",
};

export const SCHEDULE_CSV_TEMPLATE =
  "vessel_name,imo_number,shipping_line,voyage_number,port,terminal,eta,etd,ata,atd,manifest_reference\n" +
  "MAERSK TEMA,9074729,Maersk,612W,Tema,MPS Terminal 3,2026-12-20 06:00,2026-12-21 18:00,,,\n";

const normalizeHeader = (h: string) => h.toLowerCase().replace(/[\s_\-.]/g, "");

/**
 * Parses "YYYY-MM-DD", "YYYY-MM-DD HH:mm", ISO timestamps and "DD/MM/YYYY [HH:mm]"
 * (Ghana uses GMT, so values without an offset are treated as UTC).
 */
export function parseScheduleDate(raw: string): string | null | "invalid" {
  const v = raw.trim();
  if (v === "") return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(v);
  if (m) {
    const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "00"}:${m[5] ?? "00"}:${m[6] ?? "00"}${m[7] ?? "Z"}`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "invalid" : d.toISOString();
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(v);
  if (m) {
    const d = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0)));
    return Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m[1]) ? "invalid" : d.toISOString();
  }
  return "invalid";
}

export interface ScheduleCsvRow {
  vessel_name: string;
  imo_number: string;
  shipping_line: string;
  voyage_number: string;
  port: string;
  terminal: string;
  eta: string;
  etd: string;
  ata: string;
  atd: string;
  manifest_reference: string;
  source_reference: string;
}

const rowSchema = z
  .object({
    vessel_name: z.string().trim().min(2, "vessel name is required").max(100),
    imo_number: z
      .string()
      .trim()
      .transform(normalizeImoNumber)
      .refine((v) => v === "" || isValidImoNumber(v), "IMO number is not valid"),
    shipping_line: z.string().trim().max(120),
    voyage_number: z.string().trim().min(1, "voyage is required").max(40),
    port: z.string().trim().min(2, "port is required").max(100),
    terminal: z.string().trim().max(100),
    eta: z.string().refine((v) => parseScheduleDate(v) !== "invalid", "ETA is not a valid date"),
    etd: z.string().refine((v) => parseScheduleDate(v) !== "invalid", "ETD is not a valid date"),
    ata: z.string().refine((v) => parseScheduleDate(v) !== "invalid", "ATA is not a valid date"),
    atd: z.string().refine((v) => parseScheduleDate(v) !== "invalid", "ATD is not a valid date"),
    manifest_reference: z.string().trim().max(60),
    source_reference: z.string().trim().max(200),
  })
  .transform((r, ctx) => {
    const out: Record<string, string | null> = {};
    for (const key of ["eta", "etd", "ata", "atd"] as const) {
      const parsed = parseScheduleDate(r[key]);
      out[key] = parsed === "invalid" ? null : parsed;
    }
    if (out.eta && out.etd && out.etd < out.eta) ctx.addIssue({ code: "custom", path: ["etd"], message: "ETD is before ETA" });
    if (out.ata && out.atd && out.atd < out.ata) ctx.addIssue({ code: "custom", path: ["atd"], message: "ATD is before ATA" });
    return { ...r, eta: out.eta ?? null, etd: out.etd ?? null, ata: out.ata ?? null, atd: out.atd ?? null };
  });

export type ValidScheduleRow = z.output<typeof rowSchema>;

export interface ScheduleCsvResult {
  rows: ValidScheduleRow[];
  errors: { line: number; message: string }[];
  unknownHeaders: string[];
}

export const MAX_CSV_ROWS = 2000;

/** Maps parsed CSV (with a header row) to validated schedule rows, reporting errors by line number. */
export function mapScheduleCsv(text: string): ScheduleCsvResult {
  const table = parseCsv(text);
  const [header, ...body] = table;
  if (!header) return { rows: [], errors: [{ line: 1, message: "The file is empty." }], unknownHeaders: [] };
  const fields = header.map((h) => HEADER_ALIASES[normalizeHeader(h)] ?? null);
  const unknownHeaders = header.filter((_, i) => fields[i] === null).map((h) => h.trim()).filter(Boolean);
  for (const required of ["vessel_name", "voyage_number", "port"] as const) {
    if (!fields.includes(required)) {
      return { rows: [], errors: [{ line: 1, message: `Missing required column: ${required}` }], unknownHeaders };
    }
  }
  if (body.length > MAX_CSV_ROWS) {
    return { rows: [], errors: [{ line: 1, message: `Too many rows (maximum ${MAX_CSV_ROWS}).` }], unknownHeaders };
  }

  const rows: ValidScheduleRow[] = [];
  const errors: { line: number; message: string }[] = [];
  body.forEach((cells, i) => {
    const record: Record<string, string> = {
      vessel_name: "", imo_number: "", shipping_line: "", voyage_number: "", port: "", terminal: "",
      eta: "", etd: "", ata: "", atd: "", manifest_reference: "", source_reference: "",
    };
    fields.forEach((f, col) => {
      if (f) record[f] = (cells[col] ?? "").trim();
    });
    const parsed = rowSchema.safeParse(record);
    if (parsed.success) rows.push(parsed.data);
    else errors.push({ line: i + 2, message: parsed.error.issues.map((iss) => iss.message).join("; ") });
  });
  return { rows, errors, unknownHeaders };
}
