import { z } from "zod";

import { CONTAINER_SIZE_TYPES } from "@/features/shipments/constants";
import { containerNumberSchema, optionalDate, optionalText, requiredUuid } from "@/features/shipments/schemas";

import { DEPOT_EVENTS } from "./constants";

export const depotEntrySchema = z.object({
  shipmentId: requiredUuid("Choose the case"),
  containerNumber: containerNumberSchema,
  sizeType: z.enum(CONTAINER_SIZE_TYPES, { message: "Choose the size and type" }),
  sealNumber: optionalText(40, "Seal number is too long"),
  eventType: z
    .string()
    .trim()
    .refine((v) => v === "" || (DEPOT_EVENTS as readonly string[]).includes(v), "Choose a movement")
    .transform((v) => (v === "" ? null : v)),
  location: optionalText(150, "Location is too long"),
  notes: optionalText(500, "Notes are too long"),
});

/** Weight in kilograms, up to one decimal, above 0 and at most 60,000 kg. */
export const vgmWeight = z
  .string()
  .trim()
  .transform((v) => v.replace(/[,\s]/g, ""))
  .refine((v) => v === "" || (/^\d+(\.\d)?$/.test(v) && Number(v) > 0 && Number(v) <= 60000), "Enter the weight in kg (up to 60,000)")
  .transform((v) => (v === "" ? null : v));

export const weighingSchema = z.object({
  shipmentId: requiredUuid("Missing case"),
  shipmentContainerId: requiredUuid("Missing container"),
  grossMassKg: vgmWeight.refine((v) => v !== null, "Enter the weight in kg"),
  method: z.enum(["method_1", "method_2"], { message: "Choose the weighing method" }),
  weighbridgeTicket: optionalText(60, "Ticket number is too long"),
  weighedOn: optionalDate,
});
