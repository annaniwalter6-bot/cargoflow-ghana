/**
 * Vessel schedule provider adapters.
 *
 * CargoFlow records where every schedule row came from (`vessel_schedules.source`).
 * Only providers that work with data the company actually holds are enabled:
 *
 *   - manual      — staff enter schedules by hand (always available)
 *   - csv_import  — staff upload a CSV exported from a carrier, the port or Excel
 *   - mps_email   — the MPS Tema Terminal 3 daily berthing schedule PDF received by
 *                   email, read by a scheduled job and shared with every active
 *                   company (app.import_mps_berthing_schedule_all)
 *                   (src/features/vessels/mps-berthing.ts, scripts/mps-berthing.mjs)
 *
 * MPS Ghana (Meridian Port Services, Tema) and ICUMS (Ghana Revenue Authority's
 * Integrated Customs Management System) are DECLARED but NOT CONFIGURED. They
 * stay disabled until the company has written authorisation and official API
 * documentation / credentials from the operator. This module deliberately
 * contains no URLs, endpoints or scraping: nothing here guesses at an API.
 *
 * To add an authorised integration later:
 *   1. Implement `fetchSchedules` in a server-only module using the operator's
 *      documented API and credentials stored as server environment variables.
 *   2. Map responses to `ScheduleRecord` and save them with the same upsert as
 *      CSV imports (`public.import_vessel_schedules`), with `source` set to the
 *      provider id so the change history shows the origin.
 *   3. Flip `status` to "available" only after testing against the real service.
 */

export type ScheduleSourceId = "manual" | "csv_import" | "mps_email" | "mps_ghana" | "icums";

export interface ScheduleRecord {
  vesselName: string;
  imoNumber?: string | null;
  shippingLine?: string | null;
  voyageNumber: string;
  port: string;
  terminal?: string | null;
  eta?: string | null;
  etd?: string | null;
  ata?: string | null;
  atd?: string | null;
  manifestReference?: string | null;
  sourceReference?: string | null;
}

export interface ScheduleProvider {
  id: ScheduleSourceId;
  name: string;
  description: string;
  /** "available" = usable now; "not_configured" = requires authorised access first. */
  status: "available" | "not_configured";
  /** How data arrives: entered by staff, uploaded, or pulled from an authorised API. */
  kind: "manual" | "file" | "api";
  /** Only API providers fetch; others are fed by forms/uploads. */
  fetchSchedules?: (opts: { port?: string; from?: Date; to?: Date }) => Promise<ScheduleRecord[]>;
}

export class ProviderNotConfiguredError extends Error {
  constructor(provider: ScheduleSourceId) {
    super(`The ${provider} schedule integration is not configured. It requires authorised access from the operator.`);
    this.name = "ProviderNotConfiguredError";
  }
}

const notConfigured = (id: ScheduleSourceId) => async (): Promise<ScheduleRecord[]> => {
  throw new ProviderNotConfiguredError(id);
};

export const SCHEDULE_PROVIDERS: readonly ScheduleProvider[] = [
  {
    id: "manual",
    name: "Manual entry",
    description: "Schedules typed in by staff from carrier advisories or port notices.",
    status: "available",
    kind: "manual",
  },
  {
    id: "csv_import",
    name: "CSV import",
    description: "Upload a CSV file (e.g. saved from Excel). Rows are matched by vessel, voyage and port.",
    status: "available",
    kind: "file",
  },
  {
    id: "mps_email",
    name: "MPS berthing schedule (email)",
    description:
      "The MPS Tema Terminal 3 daily berthing schedule, received by email and shared with every CargoFlow company automatically. Newer reports replace older ones; every change is kept in the history.",
    status: "available",
    kind: "file",
  },
  {
    id: "mps_ghana",
    name: "MPS Ghana (Tema)",
    description: "Meridian Port Services vessel schedules. Requires an authorised data agreement and official API access.",
    status: "not_configured",
    kind: "api",
    fetchSchedules: notConfigured("mps_ghana"),
  },
  {
    id: "icums",
    name: "ICUMS (GRA)",
    description: "Ghana customs system manifests/arrivals. Requires authorisation from the Ghana Revenue Authority.",
    status: "not_configured",
    kind: "api",
    fetchSchedules: notConfigured("icums"),
  },
];

export const SOURCE_LABELS: Record<ScheduleSourceId, string> = {
  manual: "Manual entry",
  csv_import: "CSV import",
  mps_email: "MPS berthing schedule",
  mps_ghana: "MPS Ghana",
  icums: "ICUMS",
};

export function getProvider(id: ScheduleSourceId): ScheduleProvider {
  const p = SCHEDULE_PROVIDERS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown provider ${id}`);
  return p;
}
