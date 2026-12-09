import { z } from "zod";

import { DIRECTIONS, LOAD_TYPES } from "@/features/shipments/constants";
import { optionalDate, optionalDecimal, optionalInt, optionalText, optionalUuid, requiredUuid } from "@/features/shipments/schemas";

import { CONTAINER_SIZES, PARTY_ROLES } from "./constants";

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (values as readonly string[]).includes(v), message)
    .transform((v) => (v === "" ? null : (v as T[number])));

const port = (message: string) => z.string().trim().min(2, message).max(100, "Too long");

/** Client booking request (portal). `today` is the Ghana calendar date (YYYY-MM-DD). */
export function bookingRequestSchema(today: string) {
  return z
    .object({
      clientId: requiredUuid("Choose the account"),
      submissionId: requiredUuid("Please reload the page and try again"),
      direction: z.enum(DIRECTIONS, { message: "Choose import or export" }),
      loadType: z.enum(LOAD_TYPES, { message: "Choose full container or shared container" }),
      commodity: z.string().trim().min(2, "Describe the goods").max(300, "Too long"),
      containerSize: optionalEnum(CONTAINER_SIZES, "Choose a container size"),
      containerCount: optionalInt(500),
      grossWeightKg: optionalDecimal(99_999_999_999),
      volumeCbm: optionalDecimal(999_999_999),
      portOfLoading: port("Enter the port of loading"),
      portOfDischarge: port("Enter the port of discharge"),
      finalDestination: optionalText(150),
      preferredDate: optionalDate,
      cargoAddress: optionalText(300),
      notes: optionalText(1000),
    })
    .superRefine((v, ctx) => {
      if (v.loadType === "fcl" && (v.containerCount === null || v.containerCount < 1)) {
        ctx.addIssue({ code: "custom", path: ["containerCount"], message: "How many containers do you need?" });
      }
      if (v.preferredDate && v.preferredDate < today) {
        ctx.addIssue({ code: "custom", path: ["preferredDate"], message: "Choose today or a later date" });
      }
    });
}
export type BookingRequestInput = z.infer<ReturnType<typeof bookingRequestSchema>>;

export const BOOKING_REQUEST_FIELDS = [
  "clientId",
  "submissionId",
  "direction",
  "loadType",
  "commodity",
  "containerSize",
  "containerCount",
  "grossWeightKg",
  "volumeCbm",
  "portOfLoading",
  "portOfDischarge",
  "finalDestination",
  "preferredDate",
  "cargoAddress",
  "notes",
] as const;

/** Staff opens the case: shipping line booking number etc. are optional (they can be added later). */
export const acceptRequestSchema = z.object({
  requestId: requiredUuid("Missing request"),
  bookingReference: optionalText(60),
  shippingLineId: optionalUuid,
  assignedTo: optionalUuid,
});

export const declineRequestSchema = z.object({
  requestId: requiredUuid("Missing request"),
  reason: z.string().trim().min(3, "Tell the client why (at least 3 characters)").max(500, "Too long"),
});

export const partySchema = z.object({
  shipmentId: requiredUuid("Missing shipment"),
  role: z.enum(PARTY_ROLES, { message: "Choose a role" }),
  name: z.string().trim().min(2, "Enter a name").max(150, "Too long"),
  contactPerson: optionalText(100),
  phone: optionalText(40),
  email: z
    .string()
    .trim()
    .max(254, "Too long")
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email")
    .transform((v) => (v === "" ? null : v)),
  notes: optionalText(300),
});
export const PARTY_FIELDS = ["role", "name", "contactPerson", "phone", "email", "notes"] as const;
