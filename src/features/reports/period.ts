import { presetRange } from "@/features/finance-dashboard/period";

/** Season presets for the CEO report (pure; unit-tested). Default: this year. */
export const SEASON_PRESETS = ["this_month", "this_quarter", "this_year", "last_year", "custom"] as const;
export type SeasonPreset = (typeof SEASON_PRESETS)[number];
export const SEASON_LABELS: Record<SeasonPreset, string> = {
  this_month: "This month",
  this_quarter: "This quarter",
  this_year: "This year",
  last_year: "Last year",
  custom: "Custom season",
};

export interface Season {
  preset: SeasonPreset;
  from: string;
  to: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const valid = (v: string) => DATE_RE.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function seasonRange(preset: Exclude<SeasonPreset, "custom">, today: string): { from: string; to: string } {
  if (preset === "last_year") {
    const y = Number(today.slice(0, 4)) - 1;
    return { from: `${y}-01-01`, to: `${y}-12-31` };
  }
  return presetRange(preset, today);
}

/** URL → season. A custom season needs valid from/to (swapped if reversed, capped at 10 years). */
export function parseSeason(sp: Record<string, string | string[] | undefined>, today: string): Season {
  const preset = first(sp.season);
  if (preset === "custom") {
    let from = first(sp.from);
    let to = first(sp.to);
    if (valid(from) && valid(to)) {
      if (from > to) [from, to] = [to, from];
      const cap = `${Number(from.slice(0, 4)) + 10}${from.slice(4)}`;
      if (to > cap) to = cap;
      return { preset: "custom", from, to };
    }
  }
  const p = (SEASON_PRESETS as readonly string[]).includes(preset) && preset !== "custom" ? (preset as Exclude<SeasonPreset, "custom">) : "this_year";
  return { preset: p, ...seasonRange(p, today) };
}

export function seasonHref(s: { preset: SeasonPreset; from?: string; to?: string }): string {
  if (s.preset === "this_year") return "/reports";
  if (s.preset === "custom") return `/reports?season=custom&from=${s.from}&to=${s.to}`;
  return `/reports?season=${s.preset}`;
}

/** Shape returned by public.season_report. */
export interface SeasonReport {
  from: string;
  to: string;
  shipments: { total: number; import: number; export: number; fcl: number; lcl: number; by_status: Record<string, number> };
  containers: { count: number; teu: number; by_size: { size_type: string; count: number }[] };
  turnaround_days: number | null;
  by_month: { month: string; import: number; export: number; teu: number }[];
  top_clients: { id: string; name: string; shipments: number; teu: number }[];
  by_shipping_line: { name: string; shipments: number; teu: number }[];
}

/** Months between two dates (inclusive), as YYYY-MM, so empty months still show. */
export function monthsBetween(from: string, to: string, max = 36): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endY = Number(to.slice(0, 4));
  const endM = Number(to.slice(5, 7));
  while ((y < endY || (y === endY && m <= endM)) && out.length < max) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
export const monthLabel = (ym: string) => monthFmt.format(new Date(`${ym}-01T00:00:00Z`));
