import { z } from "zod";

import { isValidImoNumber, normalizeImoNumber } from "@/features/shipments/validators";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (max: number) => z.string().trim().max(max, "Too long").transform((v) => (v === "" ? null : v));
const localDateTime = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), "Enter a date and time")
  .transform((v) => (v === "" ? null : new Date(`${v}:00Z`).toISOString()));

export const scheduleSchema = z
  .object({
    vesselName: z.string().trim().min(2, "Enter the vessel name").max(100, "Too long"),
    imoNumber: z
      .string()
      .trim()
      .transform(normalizeImoNumber)
      .refine((v) => v === "" || isValidImoNumber(v), "Not a valid IMO number (7 digits with check digit)")
      .transform((v) => (v === "" ? null : v)),
    shippingLineId: z
      .string()
      .trim()
      .refine((v) => v === "" || UUID_RE.test(v), "Choose a shipping line")
      .transform((v) => (v === "" ? null : v)),
    voyageNumber: z.string().trim().min(1, "Enter the voyage").max(40, "Too long"),
    port: z.string().trim().min(2, "Enter the port").max(100, "Too long"),
    terminal: text(100),
    eta: localDateTime,
    etd: localDateTime,
    ata: localDateTime,
    atd: localDateTime,
    manifestReference: text(60),
    notes: text(500),
    verified: z.boolean(),
  })
  .refine((v) => !v.eta || !v.etd || v.etd >= v.eta, { path: ["etd"], message: "ETD cannot be before ETA" })
  .refine((v) => !v.ata || !v.atd || v.atd >= v.ata, { path: ["atd"], message: "Departure cannot be before arrival" });

