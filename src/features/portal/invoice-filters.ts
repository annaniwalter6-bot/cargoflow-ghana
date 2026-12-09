import type { PortalInvoice } from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Client-facing vocabulary and filters (applied on the server)
// ---------------------------------------------------------------------------
export const PORTAL_STATUS_FILTERS = ["unpaid", "partially_paid", "paid", "overdue", "voided"] as const;
export type PortalStatusFilter = (typeof PORTAL_STATUS_FILTERS)[number];
export const PORTAL_STATUS_FILTER_LABELS: Record<PortalStatusFilter, string> = {
  unpaid: "Unpaid",
  partially_paid: "Part-paid",
  paid: "Paid",
  overdue: "Overdue",
  voided: "Voided",
};

/** Client-facing payment status of an issued invoice (from the stored status, balance and due date). */
export function portalPaymentStatus(inv: Pick<PortalInvoice, "status" | "due_date" | "balance_due">, today: string) {
  if (inv.status === "voided") return { label: "Voided", tone: "neutral" as const };
  if (inv.status === "paid") return { label: "Paid", tone: "success" as const };
  const overdue = Boolean(inv.due_date && inv.due_date < today && Number(inv.balance_due ?? 0) > 0);
  if (overdue) return { label: "Overdue", tone: "danger" as const };
  if (inv.status === "partially_paid") return { label: "Part-paid", tone: "warning" as const };
  return { label: "Unpaid", tone: "info" as const };
}

export interface PortalInvoiceFilters {
  q: string;
  status: PortalStatusFilter | "";
  from: string;
  to: string;
  account: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parsePortalInvoiceFilters(sp: Record<string, string | string[] | undefined>): PortalInvoiceFilters {
  const status = first(sp.status);
  const date = (v: string) => (DATE_RE.test(v) && !Number.isNaN(Date.parse(v)) ? v : "");
  let from = date(first(sp.from));
  let to = date(first(sp.to));
  if (from && to && from > to) [from, to] = [to, from];
  const account = first(sp.account);
  return {
    q: first(sp.q).trim().slice(0, 100),
    status: (PORTAL_STATUS_FILTERS as readonly string[]).includes(status) ? (status as PortalStatusFilter) : "",
    from,
    to,
    account: UUID_RE.test(account) ? account : "",
  };
}

export function filterPortalInvoices(rows: PortalInvoice[], f: PortalInvoiceFilters, today: string): PortalInvoice[] {
  const q = f.q.toLowerCase();
  return rows.filter((r) => {
    if (q && !(r.invoice_number.toLowerCase().includes(q) || (r.shipment_reference ?? "").toLowerCase().includes(q))) return false;
    if (f.account && r.client_id !== f.account) return false;
    if (f.from && (!r.issue_date || r.issue_date < f.from)) return false;
    if (f.to && (!r.issue_date || r.issue_date > f.to)) return false;
    if (f.status) {
      const label = portalPaymentStatus(r, today).label;
      if (f.status === "overdue" && label !== "Overdue") return false;
      if (f.status === "unpaid" && r.status !== "issued") return false;
      if (f.status === "partially_paid" && r.status !== "partially_paid") return false;
      if (f.status === "paid" && r.status !== "paid") return false;
      if (f.status === "voided" && r.status !== "voided") return false;
    }
    return true;
  });
}
