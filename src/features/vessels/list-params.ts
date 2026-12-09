/**
 * Vessel Schedules list filters (URL-driven, server-rendered).
 *
 * "Departed" means an actual departure was recorded, OR the ETD is more than a
 * day in the past. The MPS report stops listing a vessel once it sails and
 * never gives the sailing time, so without the ETD rule sailed vessels would
 * stay "in port" for ever. The 1-day margin allows for delays.
 */
import { sanitizeSearch } from "@/features/shipments/schemas";

export const VESSEL_VIEWS = {
  current: "Current (expected or in port)",
  upcoming: "Arriving next 14 days",
  in_port: "In port now",
  past: "Departed",
  all: "All",
} as const;
export type VesselView = keyof typeof VESSEL_VIEWS;

export const BERTHING_FILTERS = ["estimated", "anchorage", "alongside"] as const;
export type BerthingFilter = (typeof BERTHING_FILTERS)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = 86_400_000;

export interface VesselListParams {
  q: string;
  port: string;
  view: VesselView;
  lineId: string | null;
  status: BerthingFilter | null;
  /** Only vessels whose gate closes within the next 48 hours. */
  gateSoon: boolean;
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export function parseVesselListParams(sp: Record<string, string | string[] | undefined>): VesselListParams {
  const view = one(sp.when);
  const line = one(sp.line);
  const status = one(sp.status);
  return {
    q: sanitizeSearch(one(sp.q)),
    port: sanitizeSearch(one(sp.port)),
    view: view in VESSEL_VIEWS ? (view as VesselView) : "current",
    lineId: UUID_RE.test(line) ? line : null,
    status: (BERTHING_FILTERS as readonly string[]).includes(status) ? (status as BerthingFilter) : null,
    gateSoon: one(sp.gate) === "48h",
  };
}

/** ISO boundaries used by the filters, computed once per request. */
export function vesselWindow(now: Date) {
  return {
    now: now.toISOString(),
    departedBefore: new Date(now.getTime() - DAY).toISOString(),
    upcomingFrom: new Date(now.getTime() - DAY).toISOString(),
    upcomingTo: new Date(now.getTime() + 14 * DAY).toISOString(),
    gateTo: new Date(now.getTime() + 2 * DAY).toISOString(),
  };
}

/** PostgREST `or` filter for "not departed" (no ATD, and ETD unknown or not long past). */
export const notDepartedFilter = (departedBefore: string) => `etd.is.null,etd.gte."${departedBefore}"`;
/** PostgREST `or` filter for "departed". */
export const departedFilter = (departedBefore: string) => `atd.not.is.null,etd.lt."${departedBefore}"`;

export function vesselListHref(p: Partial<VesselListParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.port) sp.set("port", p.port);
  if (p.view && p.view !== "current") sp.set("when", p.view);
  if (p.lineId) sp.set("line", p.lineId);
  if (p.status) sp.set("status", p.status);
  if (p.gateSoon) sp.set("gate", "48h");
  const s = sp.toString();
  return s ? `/vessels?${s}` : "/vessels";
}

/**
 * Combines OR-groups into one PostgREST `or` expression that ANDs them:
 * ["a,b", "c,d"] → "and(or(a,b),or(c,d))". Null when there is nothing to filter.
 */
export function andOfOrs(groups: string[]): string | null {
  const g = groups.filter(Boolean);
  if (g.length === 0) return null;
  if (g.length === 1) return g[0]!;
  return `and(${g.map((x) => `or(${x})`).join(",")})`;
}

/** Search group: vessel, voyages, IMO, manifest, plus any shipping lines whose name matched. */
export function searchGroup(q: string, lineIds: string[]): string {
  if (!q) return "";
  // Values are double-quoted (q never contains quotes: sanitizeSearch removes them).
  const like = `"%${q.replace(/"/g, "")}%"`;
  const parts = ["vessel_name", "voyage_number", "voyage_out", "imo_number", "manifest_reference"].map((c) => `${c}.ilike.${like}`);
  if (lineIds.length > 0) parts.push(`shipping_line_id.in.(${lineIds.join(",")})`);
  return parts.join(",");
}
