import "server-only";

import type { createClient } from "@/lib/supabase/server";

import type { RequestStatus } from "./constants";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Inbox views: what still needs someone, what is being handled, what is finished. */
export const INBOX_VIEWS = ["new", "in_review", "done"] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];
export const INBOX_VIEW_LABELS: Record<InboxView, string> = { new: "New", in_review: "In review", done: "Done" };
const VIEW_STATUSES: Record<InboxView, RequestStatus[]> = {
  new: ["submitted"],
  in_review: ["in_review"],
  done: ["accepted", "declined", "cancelled"],
};

export const parseInboxView = (v: string | string[] | undefined): InboxView =>
  typeof v === "string" && (INBOX_VIEWS as readonly string[]).includes(v) ? (v as InboxView) : "new";

const LIST_COLUMNS =
  "id, request_number, status, direction, load_type, commodity, container_size, container_count, volume_cbm, port_of_loading, port_of_discharge, preferred_date, submitted_at, decided_at, handled_by, shipment_id, clients(name), shipments(reference)";

export async function listRequests(db: Db, companyId: string, view: InboxView) {
  const { data, error } = await db
    .from("booking_requests")
    .select(LIST_COLUMNS)
    .eq("company_id", companyId)
    .in("status", VIEW_STATUSES[view])
    .order(view === "done" ? "decided_at" : "submitted_at", { ascending: view !== "done", nullsFirst: false })
    .limit(200);
  return { rows: data ?? [], error: Boolean(error) };
}

/** Counts per inbox view (for the tabs). */
export async function inboxCounts(db: Db, companyId: string): Promise<Record<InboxView, number>> {
  const count = async (statuses: RequestStatus[]) => {
    const { count: n } = await db
      .from("booking_requests")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .in("status", statuses);
    return n ?? 0;
  };
  const [n, r, d] = await Promise.all([count(VIEW_STATUSES.new), count(VIEW_STATUSES.in_review), count(VIEW_STATUSES.done)]);
  return { new: n, in_review: r, done: d };
}

export async function getRequest(db: Db, companyId: string, id: string) {
  const { data } = await db
    .from("booking_requests")
    .select("*, clients(id, name, client_code), shipments(id, reference)")
    .eq("id", id)
    .eq("company_id", companyId)
    .maybeSingle();
  return data;
}
