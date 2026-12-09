import { z } from "zod";

import { optionalDate, optionalText, optionalUuid, requiredUuid } from "@/features/shipments/schemas";

import { DECLARATION_STATUSES, DECLARATION_TYPES, PERMIT_STATUSES, PERMIT_TYPES } from "./constants";

export const declarationSchema = z
  .object({
    id: optionalUuid,
    shipmentId: requiredUuid("Shipment not found"),
    declarationType: z.enum(DECLARATION_TYPES, "Choose a declaration type"),
    declarationNumber: optionalText(60, "Declaration number is too long"),
    status: z.enum(DECLARATION_STATUSES, "Choose a status"),
    lodgedOn: optionalDate,
    assessedOn: optionalDate,
    dutyPaidOn: optionalDate,
    releasedOn: optionalDate,
    dutyReceiptReference: optionalText(60, "Receipt reference is too long"),
    queryDetails: optionalText(1000, "Query details are too long"),
    notes: optionalText(1000, "Notes are too long"),
  })
  .refine((v) => v.status === "draft" || v.status === "cancelled" || v.declarationNumber, {
    path: ["declarationNumber"],
    message: "Enter the ICUMS declaration number once it is lodged",
  })
  .refine((v) => v.status !== "query" || v.queryDetails, { path: ["queryDetails"], message: "Describe the query raised by customs" });

export const permitSchema = z
  .object({
    id: optionalUuid,
    shipmentId: requiredUuid("Shipment not found"),
    permitType: z.enum(PERMIT_TYPES, "Choose a permit type"),
    description: optionalText(200, "Description is too long"),
    issuingAgency: optionalText(120, "Agency name is too long"),
    permitNumber: optionalText(60, "Permit number is too long"),
    status: z.enum(PERMIT_STATUSES, "Choose a status"),
    appliedOn: optionalDate,
    issuedOn: optionalDate,
    expiresOn: optionalDate,
    documentId: optionalUuid,
    notes: optionalText(1000, "Notes are too long"),
  })
  .refine((v) => v.permitType !== "other" || (v.description?.length ?? 0) >= 2, {
    path: ["description"],
    message: "Say which permit this is",
  })
  .refine((v) => !v.expiresOn || !v.issuedOn || v.expiresOn >= v.issuedOn, {
    path: ["expiresOn"],
    message: "Expiry cannot be before the issue date",
  });

export const clearanceSchema = z.object({
  shipmentId: requiredUuid("Shipment not found"),
  customs_released_on: optionalDate,
  port_charges_paid_on: optionalDate,
  delivery_order_on: optionalDate,
  terminal_released_on: optionalDate,
  gate_out_on: optionalDate,
  gate_in_on: optionalDate,
  loaded_on: optionalDate,
  notes: optionalText(1000, "Notes are too long"),
});
