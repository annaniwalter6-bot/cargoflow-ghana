/**
 * Booking request and stakeholder vocabulary. Values mirror the CHECK lists in
 * supabase/migrations/20261209140000_booking_requests.sql (unit-tested).
 */
import type { StatusTone } from "@/components/data/status-badge";

export const REQUEST_STATUSES = ["submitted", "in_review", "accepted", "declined", "cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Staff wording. */
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  submitted: "New",
  in_review: "In review",
  accepted: "Accepted",
  declined: "Declined",
  cancelled: "Cancelled by client",
};

/** Client wording (portal). */
export const PORTAL_REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  submitted: "Received",
  in_review: "Being processed",
  accepted: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
};

export const REQUEST_STATUS_TONES: Record<RequestStatus, NonNullable<StatusTone>> = {
  submitted: "warning",
  in_review: "info",
  accepted: "success",
  declined: "danger",
  cancelled: "neutral",
};

/** Statuses that still need a staff decision (and that the client may cancel). */
export const OPEN_REQUEST_STATUSES: readonly RequestStatus[] = ["submitted", "in_review"];
export const isOpenRequest = (status: string): boolean => (OPEN_REQUEST_STATUSES as readonly string[]).includes(status);

export const CONTAINER_SIZES = ["20ft", "40ft", "40ft_hc", "20ft_reefer", "40ft_reefer", "other"] as const;
export type ContainerSize = (typeof CONTAINER_SIZES)[number];
export const CONTAINER_SIZE_LABELS: Record<ContainerSize, string> = {
  "20ft": "20 ft standard",
  "40ft": "40 ft standard",
  "40ft_hc": "40 ft high cube",
  "20ft_reefer": "20 ft reefer",
  "40ft_reefer": "40 ft reefer",
  other: "Other / not sure",
};

export const PARTY_ROLES = [
  "shipper",
  "consignee",
  "notify_party",
  "haulier",
  "clearing_agent",
  "depot",
  "shipping_line",
  "surveyor",
  "other",
] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];
export const PARTY_ROLE_LABELS: Record<PartyRole, string> = {
  shipper: "Shipper",
  consignee: "Consignee",
  notify_party: "Notify party",
  haulier: "Haulier / trucking",
  clearing_agent: "Clearing agent",
  depot: "Container depot",
  shipping_line: "Shipping line contact",
  surveyor: "Surveyor / inspector",
  other: "Other",
};

/** "2 × 40 ft standard", "LCL · 3.5 m³" … for lists. */
export function describeCargo(r: {
  load_type: string;
  container_count: number | null;
  container_size: string | null;
  volume_cbm: number | string | null;
}): string {
  if (r.load_type === "fcl") {
    const size = r.container_size ? (CONTAINER_SIZE_LABELS[r.container_size as ContainerSize] ?? r.container_size) : "container";
    return r.container_count ? `${r.container_count} × ${size}` : size;
  }
  return r.volume_cbm !== null && r.volume_cbm !== "" ? `LCL · ${Number(r.volume_cbm)} m³` : "LCL";
}
