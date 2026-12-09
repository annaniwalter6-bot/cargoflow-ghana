/**
 * Reporting periods for the financial dashboard (pure; unit-tested).
 * Dates are calendar dates in Ghana time (UTC+0), as YYYY-MM-DD strings.
 */

export const PERIOD_PRESETS = ["this_month", "last_month", "last_30_days", "this_quarter", "this_year", "custom"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  this_month: "This month",
  last_month: "Last month",
  last_30_days: "Last 30 days",
  this_quarter: "This quarter",
  this_year: "This year",
  custom: "Custom range",
};

export interface Period {
  preset: PeriodPreset;
  from: string;
  to: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const validDate = (v: string | undefined) => (v && DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && iso(new Date(`${v}T00:00:00Z`)) === v ? v : "");

export function presetRange(preset: Exclude<PeriodPreset, "custom">, today: string): { from: string; to: string } {
  const t = new Date(`${today}T00:00:00Z`);
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth();
  switch (preset) {
    case "this_month":
      return { from: iso(utc(y, m, 1)), to: iso(utc(y, m + 1, 0)) };
    case "last_month":
      return { from: iso(utc(y, m - 1, 1)), to: iso(utc(y, m, 0)) };
    case "last_30_days":
      return { from: iso(utc(y, m, t.getUTCDate() - 29)), to: today };
    case "this_quarter": {
      const q = Math.floor(m / 3) * 3;
      return { from: iso(utc(y, q, 1)), to: iso(utc(y, q + 3, 0)) };
    }
    case "this_year":
      return { from: iso(utc(y, 0, 1)), to: iso(utc(y, 11, 31)) };
  }
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** URL → validated period. Invalid or missing input falls back to this month; ranges over 10 years are capped. */
export function parsePeriod(sp: Record<string, string | string[] | undefined>, today: string): Period {
  const preset = first(sp.period) as PeriodPreset;
  if (preset === "custom") {
    let from = validDate(first(sp.from));
    let to = validDate(first(sp.to));
    if (from && to) {
      if (from > to) [from, to] = [to, from];
      const maxTo = iso(utc(Number(from.slice(0, 4)) + 10, Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)) - 1));
      if (to > maxTo) to = maxTo;
      return { preset, from, to };
    }
  }
  const p = (PERIOD_PRESETS as readonly string[]).includes(preset) && preset !== "custom" ? (preset as Exclude<PeriodPreset, "custom">) : "this_month";
  return { preset: p, ...presetRange(p, today) };
}

export function periodHref(p: { preset: PeriodPreset; from?: string; to?: string }): string {
  if (p.preset === "this_month") return "/dashboard/finance";
  if (p.preset === "custom") return `/dashboard/finance?period=custom&from=${p.from}&to=${p.to}`;
  return `/dashboard/finance?period=${p.preset}`;
}
