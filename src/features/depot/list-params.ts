import { sanitizeSearch } from "@/features/shipments/schemas";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export interface DepotParams {
  q: string;
  direction: "" | "import" | "export";
  caseId: string;
}

/** Depot screen: search, direction (default exports — where depot work happens) and the chosen case. */
export function parseDepotParams(sp: Record<string, string | string[] | undefined>): DepotParams {
  const direction = first(sp.direction);
  const caseId = first(sp.case);
  return {
    q: sanitizeSearch(first(sp.q)),
    direction: direction === "import" || direction === "export" ? direction : direction === "all" ? "" : "export",
    caseId: UUID_RE.test(caseId) ? caseId : "",
  };
}

export function depotHref(p: Partial<DepotParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  sp.set("direction", p.direction ? p.direction : "all");
  if (p.direction === "export") sp.delete("direction");
  if (p.caseId) sp.set("case", p.caseId);
  const s = sp.toString();
  return s ? `/depot?${s}` : "/depot";
}

/** TEU of a size/type code: 20-foot boxes count 1, everything longer 2. */
export function teuOf(sizeType: string): number {
  return sizeType.startsWith("20") ? 1 : 2;
}
