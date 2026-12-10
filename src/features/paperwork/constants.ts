import type { StatusTone } from "@/components/data/status-badge";

/**
 * VGM screens are hidden for now (owner, 2026-12-10): VGMs are submitted to the
 * shipping line outside CargoFlow and the weighbridge ticket is uploaded as a
 * shipment document. The tables, rules and tests stay; set to true to bring
 * the screens back.
 */
export const VGM_ENABLED = false;

export const VGM_STATUSES = ["draft", "submitted", "accepted", "rejected"] as const;
export type VgmStatus = (typeof VGM_STATUSES)[number];
export const VGM_STATUS_LABELS: Record<VgmStatus, string> = {
  draft: "Not submitted",
  submitted: "Submitted",
  accepted: "Verified",
  rejected: "Rejected",
};
export const VGM_STATUS_TONES: Record<VgmStatus, NonNullable<StatusTone>> = {
  draft: "neutral",
  submitted: "info",
  accepted: "success",
  rejected: "danger",
};

export const VGM_METHODS = ["method_1", "method_2"] as const;
export type VgmMethod = (typeof VGM_METHODS)[number];
export const VGM_METHOD_LABELS: Record<VgmMethod, string> = {
  method_1: "Method 1 (weighed packed)",
  method_2: "Method 2 (cargo + tare)",
};

export const BL_RELEASE_TYPES = ["original", "telex_release", "seaway_bill"] as const;
export type BlReleaseType = (typeof BL_RELEASE_TYPES)[number];
export const BL_RELEASE_LABELS: Record<BlReleaseType, string> = {
  original: "Original bills",
  telex_release: "Telex release",
  seaway_bill: "Sea waybill",
};

/** Shipping-line paperwork steps in order, with their date column. */
export const PAPERWORK_STEPS = [
  { key: "si_submitted_on", label: "Shipping instruction sent" },
  { key: "draft_bl_received_on", label: "Draft B/L received" },
  { key: "draft_bl_approved_on", label: "Draft B/L approved" },
  { key: "bl_issued_on", label: "Final B/L issued" },
] as const;
export type PaperworkStepKey = (typeof PAPERWORK_STEPS)[number]["key"];

export type PaperworkDates = Partial<Record<PaperworkStepKey, string | null>>;

/** The next paperwork step still open, or null when all are done. */
export function nextPaperworkStep(dates: PaperworkDates | null | undefined): string | null {
  for (const s of PAPERWORK_STEPS) if (!dates?.[s.key]) return s.label;
  return null;
}

/** VGM summary for a case: how many containers are verified out of all on the case. */
export function vgmSummary(containerCount: number, statuses: readonly string[]): { verified: number; total: number; problem: number; label: string } {
  const verified = statuses.filter((s) => s === "accepted").length;
  const problem = statuses.filter((s) => s === "rejected").length;
  const label = containerCount === 0 ? "No containers" : `${verified}/${containerCount} verified`;
  return { verified, total: containerCount, problem, label };
}

/** Label lookup that tolerates unknown or empty values. */
export function label(labels: Record<string, string>, value: string | null | undefined): string {
  if (!value) return "—";
  return labels[value] ?? value;
}
