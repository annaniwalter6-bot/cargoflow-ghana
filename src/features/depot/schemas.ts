import { z } from "zod";

import { CONTAINER_SIZE_TYPES } from "@/features/shipments/constants";
import { containerNumberSchema, optionalDate, optionalText, requiredUuid } from "@/features/shipments/schemas";

import { DEPOT_EVENTS, MAX_DEPOT_ROWS, type DepotRowInput } from "./constants";

export type { DepotRowInput };

/** Fields that apply to every container in one depot entry. */
export const depotSharedSchema = z.object({
  shipmentId: requiredUuid("Choose the case"),
  eventType: z
    .string()
    .trim()
    .refine((v) => v === "" || (DEPOT_EVENTS as readonly string[]).includes(v), "Choose a movement")
    .transform((v) => (v === "" ? null : v)),
  location: optionalText(150, "Location is too long"),
  notes: optionalText(500, "Notes are too long"),
});

/** One container line: number, size/type and seal. */
export const depotRowSchema = z.object({
  containerNumber: containerNumberSchema,
  sizeType: z.enum(CONTAINER_SIZE_TYPES, { message: "Choose the size and type" }),
  sealNumber: optionalText(40, "Seal number is too long"),
});

export const depotEntrySchema = depotSharedSchema.extend(depotRowSchema.shape);

export type DepotShared = z.infer<typeof depotSharedSchema>;
export type DepotRow = z.infer<typeof depotRowSchema>;

export type DepotBatchResult =
  | { ok: true; shared: DepotShared; rows: DepotRow[] }
  | { ok: false; message: string; fieldErrors: Record<string, string>; rows: DepotRowInput[] };

/**
 * Validates a depot entry with one or more container lines. Blank lines are
 * dropped; errors are keyed `containerNumber.0`, `sizeType.1`, … (index into
 * the returned `rows`), shared fields keep their own names.
 */
export function parseDepotBatch(shared: Record<string, string>, input: DepotRowInput[]): DepotBatchResult {
  const rows = input.filter((r) => r.containerNumber.trim() !== "" || r.sealNumber.trim() !== "");
  const fieldErrors: Record<string, string> = {};
  if (rows.length === 0) {
    return { ok: false, message: "Enter at least one container number.", fieldErrors: { "containerNumber.0": "Enter the container number" }, rows: input.slice(0, 1) };
  }
  if (rows.length > MAX_DEPOT_ROWS) {
    return { ok: false, message: `Record at most ${MAX_DEPOT_ROWS} containers at a time.`, fieldErrors, rows };
  }
  const sharedParsed = depotSharedSchema.safeParse(shared);
  if (!sharedParsed.success) {
    for (const issue of sharedParsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
  }
  const parsedRows: DepotRow[] = [];
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    const r = depotRowSchema.safeParse(row);
    if (!r.success) {
      for (const issue of r.error.issues) {
        const key = `${String(issue.path[0] ?? "")}.${i}`;
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return;
    }
    if (seen.has(r.data.containerNumber)) {
      fieldErrors[`containerNumber.${i}`] = "This container is already in the list";
      return;
    }
    seen.add(r.data.containerNumber);
    parsedRows.push(r.data);
  });
  if (Object.keys(fieldErrors).length > 0 || !sharedParsed.success) {
    return { ok: false, message: "Please correct the highlighted fields.", fieldErrors, rows };
  }
  return { ok: true, shared: sharedParsed.data, rows: parsedRows };
}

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
