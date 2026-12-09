import "server-only";

import { PARTY_ROLE_LABELS } from "@/features/bookings/constants";
import type { createClient } from "@/lib/supabase/server";

import {
  CONTAINER_EVENT_LABELS,
  DOCUMENT_TYPE_LABELS,
  MILESTONE_STATUS_LABELS,
  SHIPMENT_STATUS_LABELS,
  label,
} from "./constants";

type Db = Awaited<ReturnType<typeof createClient>>;
export type Option = { value: string; label: string };

/** Active clients of the company (RLS-scoped). */
export async function clientOptions(db: Db, companyId: string, includeId?: string | null): Promise<Option[]> {
  const { data } = await db
    .from("clients")
    .select("id, name, client_code, status")
    .eq("company_id", companyId)
    .order("name")
    .limit(1000);
  return (data ?? [])
    .filter((c) => c.status === "active" || c.id === includeId)
    .map((c) => ({ value: c.id, label: c.client_code ? `${c.name} (${c.client_code})` : c.name }));
}

export async function shippingLineOptions(db: Db, companyId: string): Promise<Option[]> {
  const { data } = await db.from("shipping_lines").select("id, name, is_active").eq("company_id", companyId).order("name");
  return (data ?? []).filter((l) => l.is_active).map((l) => ({ value: l.id, label: l.name }));
}

/** Active staff members (names visible to colleagues via RLS on profiles). */
export async function staffOptions(db: Db, companyId: string): Promise<Option[]> {
  const { data: members } = await db.from("company_members").select("user_id").eq("company_id", companyId).eq("status", "active");
  const ids = (members ?? []).map((m) => m.user_id);
  if (ids.length === 0) return [];
  const { data: profiles } = await db.from("profiles").select("id, full_name, email, is_active").in("id", ids);
  return (profiles ?? [])
    .filter((p) => p.is_active)
    .map((p) => ({ value: p.id, label: p.full_name || p.email }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

const dt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

/** Vessel schedules from 30 days ago onwards (or the linked one). */
export async function scheduleOptions(db: Db, companyId: string, includeId?: string | null): Promise<Option[]> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data } = await db
    .from("vessel_schedules")
    .select("id, vessel_name, voyage_number, port, eta")
    .eq("company_id", companyId)
    .or(`eta.gte.${since},eta.is.null${includeId ? `,id.eq.${includeId}` : ""}`)
    .order("eta", { ascending: true, nullsFirst: false })
    .limit(300);
  return (data ?? []).map((s) => ({
    value: s.id,
    label: `${s.vessel_name} ${s.voyage_number} · ${s.port}${s.eta ? ` · ETA ${dt.format(new Date(s.eta))}` : ""}`,
  }));
}

export async function profileNames(db: Db, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (unique.length === 0) return new Map();
  const { data } = await db.from("profiles").select("id, full_name, email").in("id", unique);
  return new Map((data ?? []).map((p) => [p.id, p.full_name || p.email]));
}

export interface ActivityItem {
  at: string;
  kind: "request" | "status" | "milestone" | "container" | "document" | "task" | "party";
  title: string;
  detail?: string;
  actorId: string | null;
}

/**
 * Shipment-linked activity history: status changes, milestone history,
 * container movements, documents and tasks merged into one timeline.
 */
export async function shipmentActivity(db: Db, shipmentId: string): Promise<ActivityItem[]> {
  const [status, milestones, events, docs, tasks, request, parties] = await Promise.all([
    db.from("shipment_status_events").select("from_status, to_status, note, created_by, created_at").eq("shipment_id", shipmentId),
    db
      .from("shipment_milestone_events")
      .select("from_status, to_status, note, created_by, created_at, milestone_id, shipment_milestones(name)")
      .eq("shipment_id", shipmentId),
    db
      .from("container_events")
      .select("event_type, occurred_at, location, recorded_by, voided_at, void_reason, created_at, containers(container_number)")
      .eq("shipment_id", shipmentId),
    db.from("shipment_documents").select("title, document_type, uploaded_by, created_at").eq("shipment_id", shipmentId),
    db.from("tasks").select("title, status, created_by, created_at, completed_at, completed_by").eq("shipment_id", shipmentId),
    db
      .from("booking_requests")
      .select("request_number, submitted_by, submitted_at, handled_by, picked_up_at, decided_by, decided_at")
      .eq("shipment_id", shipmentId)
      .maybeSingle(),
    db.from("shipment_parties").select("role, name, created_by, created_at").eq("shipment_id", shipmentId),
  ]);

  const items: ActivityItem[] = [];
  const r = request.data;
  if (r) {
    items.push({ at: r.submitted_at, kind: "request", title: `Booking requested by the client (${r.request_number})`, actorId: r.submitted_by });
    if (r.picked_up_at && r.picked_up_at !== r.decided_at) items.push({ at: r.picked_up_at, kind: "request", title: "Request picked up", actorId: r.handled_by });
    if (r.decided_at) items.push({ at: r.decided_at, kind: "request", title: "Request accepted — case opened", actorId: r.decided_by });
  }
  for (const p of parties.data ?? []) {
    items.push({ at: p.created_at, kind: "party", title: `Stakeholder added: ${p.name}`, detail: label(PARTY_ROLE_LABELS, p.role), actorId: p.created_by });
  }
  for (const s of status.data ?? []) {
    items.push({
      at: s.created_at,
      kind: "status",
      title: s.from_status ? `Status: ${label(SHIPMENT_STATUS_LABELS, s.from_status)} → ${label(SHIPMENT_STATUS_LABELS, s.to_status)}` : "Booking created",
      detail: s.note ?? undefined,
      actorId: s.created_by,
    });
  }
  for (const m of milestones.data ?? []) {
    const name = m.shipment_milestones?.name ?? "Milestone";
    items.push({
      at: m.created_at,
      kind: "milestone",
      title: m.from_status && m.from_status !== m.to_status ? `${name}: ${label(MILESTONE_STATUS_LABELS, m.to_status)}` : `${name} updated`,
      detail: m.note ?? undefined,
      actorId: m.created_by,
    });
  }
  for (const e of events.data ?? []) {
    items.push({
      at: e.created_at,
      kind: "container",
      title: `${e.containers?.container_number ?? "Container"}: ${label(CONTAINER_EVENT_LABELS, e.event_type)}${e.voided_at ? " (voided)" : ""}`,
      detail: [e.location, e.void_reason ? `Voided: ${e.void_reason}` : null].filter(Boolean).join(" · ") || undefined,
      actorId: e.recorded_by,
    });
  }
  for (const d of docs.data ?? []) {
    items.push({ at: d.created_at, kind: "document", title: `Document uploaded: ${d.title}`, detail: label(DOCUMENT_TYPE_LABELS, d.document_type), actorId: d.uploaded_by });
  }
  for (const t of tasks.data ?? []) {
    items.push({ at: t.created_at, kind: "task", title: `Task created: ${t.title}`, actorId: t.created_by });
    if (t.completed_at) items.push({ at: t.completed_at, kind: "task", title: `Task completed: ${t.title}`, actorId: t.completed_by });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}
