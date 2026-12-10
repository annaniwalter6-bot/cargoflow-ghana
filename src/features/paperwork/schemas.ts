import { z } from "zod";

import { vgmWeight } from "@/features/depot/schemas";
import { optionalDate, optionalText, optionalUuid, requiredUuid } from "@/features/shipments/schemas";

import { BL_RELEASE_TYPES, VGM_METHODS, VGM_STATUSES } from "./constants";

export const vgmSchema = z
  .object({
    id: optionalUuid,
    shipmentId: requiredUuid("Missing case"),
    shipmentContainerId: requiredUuid("Missing container"),
    grossMassKg: vgmWeight,
    method: z
      .string()
      .trim()
      .refine((v) => v === "" || (VGM_METHODS as readonly string[]).includes(v), "Choose the method")
      .transform((v) => (v === "" ? null : v)),
    weighbridgeTicket: optionalText(60, "Ticket number is too long"),
    weighedOn: optionalDate,
    signatoryName: optionalText(120, "Name is too long"),
    status: z.enum(VGM_STATUSES, "Choose a status"),
    submittedOn: optionalDate,
    rejectionReason: optionalText(500, "Reason is too long"),
    notes: optionalText(500, "Notes are too long"),
  })
  .refine((v) => v.status === "draft" || v.status === "rejected" || (v.grossMassKg && v.method), {
    path: ["grossMassKg"],
    message: "Enter the weight and method before submitting",
  })
  .refine((v) => v.status === "draft" || v.status === "rejected" || (v.signatoryName && v.signatoryName.length >= 2), {
    path: ["signatoryName"],
    message: "Enter the name of the person signing the VGM",
  })
  .refine((v) => v.status !== "rejected" || (v.rejectionReason && v.rejectionReason.length >= 3), {
    path: ["rejectionReason"],
    message: "Give the shipping line's reason",
  });

export const paperworkSchema = z
  .object({
    shipmentId: requiredUuid("Missing case"),
    siSubmittedOn: optionalDate,
    siReference: optionalText(60, "Reference is too long"),
    draftBlReceivedOn: optionalDate,
    draftBlApprovedOn: optionalDate,
    blIssuedOn: optionalDate,
    blReleaseType: z
      .string()
      .trim()
      .refine((v) => v === "" || (BL_RELEASE_TYPES as readonly string[]).includes(v), "Choose how the B/L is released")
      .transform((v) => (v === "" ? null : v)),
    notes: optionalText(1000, "Notes are too long"),
  })
  .refine((v) => !v.draftBlApprovedOn || !v.draftBlReceivedOn || v.draftBlApprovedOn >= v.draftBlReceivedOn, {
    path: ["draftBlApprovedOn"],
    message: "Approval cannot be before the draft was received",
  });
