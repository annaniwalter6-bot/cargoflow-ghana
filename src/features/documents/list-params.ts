/**
 * Documents register filters (URL-driven, server-rendered).
 */
import { DOCUMENT_TYPES, type DocumentType } from "@/features/shipments/constants";
import { sanitizeSearch } from "@/features/shipments/schemas";

export const DOCUMENT_PERIODS = { all: "Any time", "7d": "Last 7 days", "30d": "Last 30 days" } as const;
export type DocumentPeriod = keyof typeof DOCUMENT_PERIODS;

export interface DocumentListParams {
  q: string;
  type: DocumentType | null;
  period: DocumentPeriod;
  direction: "import" | "export" | null;
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export function parseDocumentListParams(sp: Record<string, string | string[] | undefined>): DocumentListParams {
  const type = one(sp.type);
  const period = one(sp.when);
  const direction = one(sp.direction);
  return {
    q: sanitizeSearch(one(sp.q)),
    type: (DOCUMENT_TYPES as readonly string[]).includes(type) ? (type as DocumentType) : null,
    period: period in DOCUMENT_PERIODS ? (period as DocumentPeriod) : "all",
    direction: direction === "import" || direction === "export" ? direction : null,
  };
}

/** Earliest upload time for the period (ISO), or null for "any time". */
export function periodStart(period: DocumentPeriod, now: Date): string | null {
  if (period === "7d") return new Date(now.getTime() - 7 * 86_400_000).toISOString();
  if (period === "30d") return new Date(now.getTime() - 30 * 86_400_000).toISOString();
  return null;
}

/**
 * PostgREST `or` filter for the search box: document title or file name, or any
 * shipment whose reference / booking / commodity / client matched (ids looked up first).
 * Values are double-quoted; sanitizeSearch already removed quotes and separators.
 */
export function documentSearchFilter(q: string, shipmentIds: string[]): string | null {
  if (!q) return null;
  const like = `"%${q.replace(/"/g, "")}%"`;
  const parts = [`title.ilike.${like}`, `file_name.ilike.${like}`];
  if (shipmentIds.length > 0) parts.push(`shipment_id.in.(${shipmentIds.join(",")})`);
  return parts.join(",");
}

export function documentListHref(p: Partial<DocumentListParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.type) sp.set("type", p.type);
  if (p.period && p.period !== "all") sp.set("when", p.period);
  if (p.direction) sp.set("direction", p.direction);
  const s = sp.toString();
  return s ? `/documents?${s}` : "/documents";
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
