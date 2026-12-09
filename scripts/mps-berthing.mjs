// Reads an MPS "BERTHING SCHEDULE" PDF (as received by email) and prints the
// SQL that imports it with app.import_mps_berthing_schedule().
//
// Usage (needs poppler's `pdftotext`):
//   node --experimental-strip-types scripts/mps-berthing.mjs <file.pdf|file.txt> \
//     (--all-companies | --company-id <uuid>) --ref <unique email/file reference> \
//     [--received-at <ISO time>] [--file-name <original file name>] [--json]
//
// --all-companies (the normal mode) shares the schedule with every active
// company via app.import_mps_berthing_schedule_all(); --company-id imports into
// one company only.
// --json prints the parsed schedule instead of SQL (for checking).
// The SQL is meant to be run with database-owner / service-role rights
// (the scheduled job uses the Supabase connector). It is idempotent per --ref.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

import { lineOperatorName, parseMpsBerthingSchedule } from "../src/features/vessels/mps-berthing.ts";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"));
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const fail = (msg) => {
  console.error(`mps-berthing: ${msg}`);
  process.exit(1);
};
if (!file) fail("give the PDF (or pdftotext output) file");

const text = file.toLowerCase().endsWith(".pdf")
  ? execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 })
  : readFileSync(file, "utf8");
const schedule = parseMpsBerthingSchedule(text);

const rows = schedule.rows.map((r) => ({
  vessel_name: r.vesselName,
  line_code: r.lineCode,
  shipping_line: lineOperatorName(r.lineCode),
  berth: r.berth,
  voyage_in: r.voyageIn,
  voyage_out: r.voyageOut,
  service: r.service,
  eta_ata: r.etaAta,
  etb_atb: r.etbAtb,
  booking_cutoff: r.bookingCutoff,
  gate_closes: r.gateCloses,
  etd: r.etd,
  status: r.status,
}));
const issues = schedule.issues.map((i) => ({ line: i.line, message: i.message, text: i.text.slice(0, 200) }));

if (args.includes("--json")) {
  console.log(JSON.stringify({ generatedAt: schedule.generatedAt, rows, issues }, null, 2));
  process.exit(0);
}

const allCompanies = args.includes("--all-companies");
const companyId = opt("company-id");
const ref = opt("ref");
if (allCompanies && companyId) fail("use either --all-companies or --company-id, not both");
if (!allCompanies && (!companyId || !/^[0-9a-f-]{36}$/i.test(companyId))) fail("--all-companies or --company-id <uuid> is required");
if (!ref) fail("--ref is required");
const receivedAt = opt("received-at");
if (receivedAt && Number.isNaN(Date.parse(receivedAt))) fail("--received-at must be an ISO date-time");

// Dollar-quote every value with a random tag that cannot occur in the content.
const tag = `$mps_${randomBytes(6).toString("hex")}$`;
const lit = (v) => {
  if (v === undefined || v === null) return "null";
  const s = String(v);
  if (s.includes(tag)) fail("unexpected content");
  return `${tag}${s}${tag}`;
};

console.log(
  [
    allCompanies ? "select app.import_mps_berthing_schedule_all(" : "select app.import_mps_berthing_schedule(",
    ...(allCompanies ? [] : [`  ${lit(companyId)}::uuid,`]),
    `  ${lit(ref)},`,
    `  ${schedule.generatedAt ? `${lit(schedule.generatedAt)}::timestamptz` : "null"},`,
    `  ${lit(JSON.stringify(rows))}::jsonb,`,
    `  ${lit(JSON.stringify(issues))}::jsonb,`,
    `  ${lit(opt("file-name"))},`,
    `  ${receivedAt ? `${lit(receivedAt)}::timestamptz` : "null"}`,
    ") as result;",
  ].join("\n"),
);
