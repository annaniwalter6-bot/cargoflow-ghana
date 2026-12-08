/**
 * Shipment vocabulary shared by server and client code. Values mirror the
 * CHECK constraints and rules in supabase/migrations/20261208120200_* and
 * 20261208120300_* (unit-tested against the SQL in constants.test.ts).
 */
import type { StatusTone } from "@/components/data/status-badge";

export const DIRECTIONS = ["import", "export"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const DIRECTION_LABELS: Record<Direction, string> = { import: "Import", export: "Export" };

export const LOAD_TYPES = ["fcl", "lcl"] as const;
export type LoadType = (typeof LOAD_TYPES)[number];
export const LOAD_TYPE_LABELS: Record<LoadType, string> = { fcl: "FCL (full container)", lcl: "LCL (groupage)" };

export const SHIPMENT_STATUSES = ["booked", "in_progress", "on_hold", "completed", "cancelled"] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  booked: "Booked",
  in_progress: "In progress",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const SHIPMENT_STATUS_TONES: Record<ShipmentStatus, NonNullable<StatusTone>> = {
  booked: "info",
  in_progress: "info",
  on_hold: "warning",
  completed: "success",
  cancelled: "neutral",
};
/** Statuses counted as "active" on dashboards and filters. */
export const ACTIVE_STATUSES: readonly ShipmentStatus[] = ["booked", "in_progress", "on_hold"];

/** Mirrors app.shipment_status_change_allowed(). */
export const STATUS_TRANSITIONS: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  booked: ["in_progress", "on_hold", "cancelled"],
  in_progress: ["on_hold", "completed", "cancelled"],
  on_hold: ["in_progress", "cancelled"],
  completed: [],
  cancelled: [],
};
/** Moving to these statuses requires a note (enforced in the database). */
export const STATUSES_REQUIRING_NOTE: readonly ShipmentStatus[] = ["on_hold", "cancelled"];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: "Low", normal: "Normal", high: "High", urgent: "Urgent" };
export const PRIORITY_TONES: Record<Priority, NonNullable<StatusTone>> = {
  low: "neutral",
  normal: "neutral",
  high: "warning",
  urgent: "danger",
};

export const QUANTITY_UNITS = [
  "packages", "cartons", "pallets", "bags", "drums", "pieces", "units", "bales", "crates", "rolls",
] as const;
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

export const INCOTERMS = ["EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"] as const;

export const MILESTONE_STATUSES = ["pending", "in_progress", "completed", "not_applicable"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];
export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  pending: "Pending",
  in_progress: "In progress",
  completed: "Completed",
  not_applicable: "Not applicable",
};
export const MILESTONE_STATUS_TONES: Record<MilestoneStatus, NonNullable<StatusTone>> = {
  pending: "neutral",
  in_progress: "info",
  completed: "success",
  not_applicable: "neutral",
};

export const CONTAINER_SIZE_TYPES = [
  "20GP", "40GP", "40HC", "45HC", "20RF", "40RF", "20OT", "40OT", "20FR", "40FR", "20TK",
] as const;
export type ContainerSizeType = (typeof CONTAINER_SIZE_TYPES)[number];
export const CONTAINER_SIZE_LABELS: Record<ContainerSizeType, string> = {
  "20GP": "20' general purpose",
  "40GP": "40' general purpose",
  "40HC": "40' high cube",
  "45HC": "45' high cube",
  "20RF": "20' reefer",
  "40RF": "40' reefer",
  "20OT": "20' open top",
  "40OT": "40' open top",
  "20FR": "20' flat rack",
  "40FR": "40' flat rack",
  "20TK": "20' tank",
};

export const CONTAINER_EVENT_TYPES = [
  "empty_collected", "stuffed", "gate_in", "loaded", "discharged", "gate_out", "empty_returned",
] as const;
export type ContainerEventType = (typeof CONTAINER_EVENT_TYPES)[number];
export const CONTAINER_EVENT_LABELS: Record<ContainerEventType, string> = {
  empty_collected: "Empty container collected",
  stuffed: "Stuffing completed",
  gate_in: "Terminal gate-in",
  loaded: "Loaded on vessel",
  discharged: "Discharged from vessel",
  gate_out: "Gate-out from terminal",
  empty_returned: "Empty container returned",
};
/** Typical order per direction (used to suggest the next movement). */
export const CONTAINER_EVENT_ORDER: Record<Direction, readonly ContainerEventType[]> = {
  import: ["loaded", "discharged", "gate_out", "empty_returned"],
  export: ["empty_collected", "stuffed", "gate_in", "loaded", "discharged"],
};

export const DEADLINE_STATES = ["not_tracked", "running", "due_soon", "overdue", "closed", "closed_late"] as const;
export type DeadlineState = (typeof DEADLINE_STATES)[number];
export const DEADLINE_STATE_LABELS: Record<DeadlineState, string> = {
  not_tracked: "Not tracked",
  running: "Within free time",
  due_soon: "Due soon",
  overdue: "Overdue",
  closed: "Closed on time",
  closed_late: "Closed late",
};
export const DEADLINE_STATE_TONES: Record<DeadlineState, NonNullable<StatusTone>> = {
  not_tracked: "neutral",
  running: "success",
  due_soon: "warning",
  overdue: "danger",
  closed: "neutral",
  closed_late: "warning",
};

export const DOCUMENT_TYPES = [
  "bill_of_lading", "commercial_invoice", "packing_list", "certificate_of_origin", "customs_declaration",
  "delivery_order", "release_order", "permit", "photo", "other",
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  bill_of_lading: "Bill of lading",
  commercial_invoice: "Commercial invoice",
  packing_list: "Packing list",
  certificate_of_origin: "Certificate of origin",
  customs_declaration: "Customs declaration",
  delivery_order: "Delivery order",
  release_order: "Release order",
  permit: "Permit / licence",
  photo: "Photo",
  other: "Other",
};
export const DOCUMENT_BUCKET = "shipment-documents";
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const ALLOWED_DOCUMENT_TYPES = [
  "application/pdf", "image/jpeg", "image/png", "image/webp",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/msword", "text/csv",
] as const;

export function label<T extends string>(labels: Record<T, string>, value: string | null | undefined): string {
  if (!value) return "—";
  return (labels as Record<string, string>)[value] ?? value;
}

/** Manage permission for a direction (owner decision: officers are direction-scoped). */
export function managePermissionFor(direction: Direction): "shipments.manage_import" | "shipments.manage_export" {
  return direction === "import" ? "shipments.manage_import" : "shipments.manage_export";
}
