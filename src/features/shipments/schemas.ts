import { z } from "zod";

import {
  CONTAINER_EVENT_TYPES,
  CONTAINER_SIZE_TYPES,
  DIRECTIONS,
  DOCUMENT_TYPES,
  INCOTERMS,
  LOAD_TYPES,
  MILESTONE_STATUSES,
  PRIORITIES,
  QUANTITY_UNITS,
  SHIPMENT_STATUSES,
  STATUSES_REQUIRING_NOTE,
} from "./constants";
import { isValidContainerNumber, normalizeContainerNumber } from "./validators";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "" → null; otherwise trimmed and length-checked. */
export const optionalText = (max: number, message = "Too long") =>
  z.string().trim().max(max, message).transform((v) => (v === "" ? null : v));

export const optionalUuid = z
  .string()
  .trim()
  .refine((v) => v === "" || UUID_RE.test(v), "Choose a valid option")
  .transform((v) => (v === "" ? null : v));

export const requiredUuid = (message: string) => z.string().trim().regex(UUID_RE, message);

export const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || (DATE_RE.test(v) && !Number.isNaN(Date.parse(v))), "Enter a valid date")
  .transform((v) => (v === "" ? null : v));

/** Optional non-negative decimal with up to `scale` decimals (kept as a string for numeric columns). */
export const optionalDecimal = (max: number, scale = 3) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`).test(v) && Number(v) <= max), "Enter a valid number")
    .transform((v) => (v === "" ? null : v));

export const optionalInt = (max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= max), "Enter a whole number")
    .transform((v) => (v === "" ? null : Number(v)));

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (values as readonly string[]).includes(v), message)
    .transform((v) => (v === "" ? null : (v as T[number])));

/** Fields editable on both create and edit (direction is fixed at creation). */
const shipmentFields = {
  clientId: requiredUuid("Choose a client"),
  loadType: z.enum(LOAD_TYPES, { message: "Choose FCL or LCL" }),
  priority: z.enum(PRIORITIES, { message: "Choose a priority" }),
  bookingReference: optionalText(60),
  commodity: z.string().trim().min(2, "Describe the commodity").max(300, "Too long"),
  quantity: optionalInt(10_000_000),
  quantityUnit: optionalEnum(QUANTITY_UNITS, "Choose a unit"),
  grossWeightKg: optionalDecimal(99_999_999_999),
  volumeCbm: optionalDecimal(999_999_999),
  shippingLineId: optionalUuid,
  vesselScheduleId: optionalUuid,
  vesselName: optionalText(100),
  voyageNumber: optionalText(40),
  portOfLoading: optionalText(100),
  portOfDischarge: optionalText(100),
  finalDestination: optionalText(150),
  shipmentDate: optionalDate,
  etd: optionalDate,
  eta: optionalDate,
  ata: optionalDate,
  incoterm: optionalEnum(INCOTERMS, "Choose an Incoterm"),
  billOfLadingNo: optionalText(60),
  assignedTo: optionalUuid,
  internalNotes: optionalText(2000),
};

const etaAfterEtd = (v: { etd: string | null; eta: string | null }) => !v.etd || !v.eta || v.eta >= v.etd;

export const createShipmentSchema = z
  .object({ direction: z.enum(DIRECTIONS, { message: "Choose import or export" }), ...shipmentFields })
  .refine(etaAfterEtd, { path: ["eta"], message: "ETA cannot be before ETD" });

export const updateShipmentSchema = z
  .object(shipmentFields)
  .refine(etaAfterEtd, { path: ["eta"], message: "ETA cannot be before ETD" });

export type ShipmentInput = z.infer<typeof updateShipmentSchema>;

/** Maps validated form input to database columns. */
export function toShipmentColumns(v: ShipmentInput) {
  return {
    client_id: v.clientId,
    load_type: v.loadType,
    priority: v.priority,
    booking_reference: v.bookingReference,
    commodity: v.commodity,
    quantity: v.quantity,
    quantity_unit: v.quantityUnit,
    gross_weight_kg: v.grossWeightKg === null ? null : Number(v.grossWeightKg),
    volume_cbm: v.volumeCbm === null ? null : Number(v.volumeCbm),
    shipping_line_id: v.shippingLineId,
    vessel_schedule_id: v.vesselScheduleId,
    vessel_name: v.vesselName,
    voyage_number: v.voyageNumber,
    port_of_loading: v.portOfLoading,
    port_of_discharge: v.portOfDischarge,
    final_destination: v.finalDestination,
    shipment_date: v.shipmentDate,
    etd: v.etd,
    eta: v.eta,
    ata: v.ata,
    incoterm: v.incoterm,
    bill_of_lading_no: v.billOfLadingNo,
    assigned_to: v.assignedTo,
    internal_notes: v.internalNotes,
  };
}

export const SHIPMENT_FORM_FIELDS = ["direction", ...Object.keys(shipmentFields)] as const;

export const statusChangeSchema = z
  .object({
    shipmentId: requiredUuid("Missing shipment"),
    toStatus: z.enum(SHIPMENT_STATUSES, { message: "Choose a status" }),
    note: z.string().trim().max(500, "Keep the note under 500 characters"),
  })
  .refine((v) => !(STATUSES_REQUIRING_NOTE as readonly string[]).includes(v.toStatus) || v.note.length >= 3, {
    path: ["note"],
    message: "Add a short note explaining why",
  });

export const milestoneUpdateSchema = z.object({
  milestoneId: requiredUuid("Missing milestone"),
  status: z.enum(MILESTONE_STATUSES, { message: "Choose a status" }),
  responsibleId: optionalUuid,
  dueOn: optionalDate,
  notes: optionalText(1000),
});

export const adhocMilestoneSchema = z.object({
  shipmentId: requiredUuid("Missing shipment"),
  name: z.string().trim().min(2, "Name the milestone").max(120, "Too long"),
  isRequired: z.boolean(),
  sortOrder: optionalInt(10_000),
});

export const containerNumberSchema = z
  .string()
  .transform(normalizeContainerNumber)
  .refine(isValidContainerNumber, "Not a valid ISO 6346 container number (check the letters and check digit)");

export const linkContainerSchema = z.object({
  shipmentId: requiredUuid("Missing shipment"),
  containerNumber: containerNumberSchema,
  sizeType: z.enum(CONTAINER_SIZE_TYPES, { message: "Choose a size/type" }),
  shippingLineId: optionalUuid,
  sealNumber: optionalText(40),
  demurrageFreeDays: optionalInt(120),
  detentionFreeDays: optionalInt(120),
});

export const containerEventSchema = z.object({
  shipmentId: requiredUuid("Missing shipment"),
  containerId: requiredUuid("Missing container"),
  eventType: z.enum(CONTAINER_EVENT_TYPES, { message: "Choose a movement" }),
  occurredAt: z
    .string()
    .trim()
    .refine((v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), "Enter date and time"),
  location: optionalText(150),
  notes: optionalText(500),
});

export const voidEventSchema = z.object({
  eventId: z.string().trim().regex(/^\d+$/, "Missing movement"),
  reason: z.string().trim().min(3, "Give a reason").max(300, "Too long"),
});

export const documentRegistrationSchema = z.object({
  shipmentId: requiredUuid("Missing shipment"),
  milestoneId: optionalUuid,
  documentType: z.enum(DOCUMENT_TYPES, { message: "Choose a document type" }),
  title: z.string().trim().min(2, "Give the document a title").max(200, "Too long"),
  storagePath: z.string().trim().min(10).max(500),
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().positive(),
  clientVisible: z.boolean().default(true),
});

/** Converts a local "YYYY-MM-DDTHH:mm" (Ghana time, UTC+0) to an ISO timestamp. */
export function ghanaLocalToIso(value: string): string {
  return new Date(`${value}:00Z`).toISOString();
}

// ---------------------------------------------------------------------------
// List filters (URL → validated options)
// ---------------------------------------------------------------------------
export const SHIPMENTS_PAGE_SIZE = 25;
export const SHIPMENT_SORT_KEYS = ["created_at", "reference", "eta", "shipment_date"] as const;
export type ShipmentSortKey = (typeof SHIPMENT_SORT_KEYS)[number];

export interface ShipmentListParams {
  q: string;
  direction: (typeof DIRECTIONS)[number] | "";
  status: (typeof SHIPMENT_STATUSES)[number] | "active" | "";
  priority: (typeof PRIORITIES)[number] | "";
  clientId: string;
  sort: ShipmentSortKey;
  dir: "asc" | "desc";
  page: number;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Strips PostgREST filter and LIKE metacharacters so search is a literal substring. */
export function sanitizeSearch(raw: string): string {
  return raw.replace(/[,()"\\%_*:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

export function parseShipmentListParams(sp: Record<string, string | string[] | undefined>): ShipmentListParams {
  const direction = first(sp.direction);
  const status = first(sp.status);
  const priority = first(sp.priority);
  const clientId = first(sp.client);
  const sort = first(sp.sort);
  const page = Number.parseInt(first(sp.page), 10);
  return {
    q: sanitizeSearch(first(sp.q)),
    direction: (DIRECTIONS as readonly string[]).includes(direction) ? (direction as ShipmentListParams["direction"]) : "",
    status:
      status === "active" || (SHIPMENT_STATUSES as readonly string[]).includes(status)
        ? (status as ShipmentListParams["status"])
        : "",
    priority: (PRIORITIES as readonly string[]).includes(priority) ? (priority as ShipmentListParams["priority"]) : "",
    clientId: UUID_RE.test(clientId) ? clientId : "",
    sort: (SHIPMENT_SORT_KEYS as readonly string[]).includes(sort) ? (sort as ShipmentSortKey) : "created_at",
    dir: first(sp.dir) === "asc" ? "asc" : "desc",
    page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

export function shipmentListHref(p: Partial<ShipmentListParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.direction) sp.set("direction", p.direction);
  if (p.status) sp.set("status", p.status);
  if (p.priority) sp.set("priority", p.priority);
  if (p.clientId) sp.set("client", p.clientId);
  if (p.sort && p.sort !== "created_at") sp.set("sort", p.sort);
  if (p.dir === "asc") sp.set("dir", "asc");
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const s = sp.toString();
  return s ? `/shipments?${s}` : "/shipments";
}
