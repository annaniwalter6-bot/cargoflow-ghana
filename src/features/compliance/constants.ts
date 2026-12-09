import type { StatusTone } from "@/components/data/status-badge";

type Tone = NonNullable<StatusTone>;

export const DECLARATION_TYPES = ["import", "export", "transit", "other"] as const;
export type DeclarationType = (typeof DECLARATION_TYPES)[number];
export const DECLARATION_TYPE_LABELS: Record<DeclarationType, string> = {
  import: "Import declaration",
  export: "Export declaration",
  transit: "Transit",
  other: "Other",
};

/** Same list and order as the CHECK constraint on customs_declarations.status. */
export const DECLARATION_STATUSES = [
  "draft", "lodged", "under_assessment", "query", "assessed", "duty_paid", "released", "rejected", "cancelled",
] as const;
export type DeclarationStatus = (typeof DECLARATION_STATUSES)[number];
export const DECLARATION_STATUS_LABELS: Record<DeclarationStatus, string> = {
  draft: "Draft",
  lodged: "Lodged",
  under_assessment: "Under assessment",
  query: "Query raised",
  assessed: "Assessed",
  duty_paid: "Duty paid",
  released: "Released by customs",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
export const DECLARATION_STATUS_TONES: Record<DeclarationStatus, Tone> = {
  draft: "neutral",
  lodged: "info",
  under_assessment: "info",
  query: "danger",
  assessed: "info",
  duty_paid: "info",
  released: "success",
  rejected: "danger",
  cancelled: "neutral",
};

/** Same list as the CHECK constraint on shipment_permits.permit_type. */
export const PERMIT_TYPES = [
  "fda", "gsa", "epa", "phytosanitary", "cocobod", "export_permit", "import_permit", "duty_exemption", "other",
] as const;
export type PermitType = (typeof PERMIT_TYPES)[number];
export const PERMIT_TYPE_LABELS: Record<PermitType, string> = {
  fda: "FDA permit",
  gsa: "GSA certificate",
  epa: "EPA permit",
  phytosanitary: "Phytosanitary certificate",
  cocobod: "COCOBOD permit",
  export_permit: "Export permit",
  import_permit: "Import licence / permit",
  duty_exemption: "Duty exemption",
  other: "Other",
};
/** Suggested issuing agency for each permit type (editable). */
export const PERMIT_DEFAULT_AGENCY: Record<PermitType, string> = {
  fda: "Food and Drugs Authority",
  gsa: "Ghana Standards Authority",
  epa: "Environmental Protection Agency",
  phytosanitary: "Plant Protection and Regulatory Services Directorate",
  cocobod: "Ghana Cocoa Board",
  export_permit: "",
  import_permit: "Ministry of Trade and Industry",
  duty_exemption: "Ministry of Finance",
  other: "",
};

export const PERMIT_STATUSES = ["required", "applied", "approved", "rejected", "expired", "not_required"] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];
export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  required: "Required",
  applied: "Applied",
  approved: "Approved",
  rejected: "Rejected",
  expired: "Expired",
  not_required: "Not required",
};
export const PERMIT_STATUS_TONES: Record<PermitStatus, Tone> = {
  required: "warning",
  applied: "info",
  approved: "success",
  rejected: "danger",
  expired: "danger",
  not_required: "neutral",
};

/** Stage computed by the shipment_compliance view. */
export const COMPLIANCE_STAGES = [
  "not_declared", "declared", "action_needed", "duty_paid", "customs_released", "port_released", "gated_in", "gated_out", "loaded",
] as const;
export type ComplianceStage = (typeof COMPLIANCE_STAGES)[number];
export const COMPLIANCE_STAGE_LABELS: Record<ComplianceStage, string> = {
  not_declared: "Not declared yet",
  declared: "With customs",
  action_needed: "Query / rejected",
  duty_paid: "Duty paid",
  customs_released: "Released by customs",
  port_released: "Released by terminal",
  gated_in: "Gated in",
  gated_out: "Gated out",
  loaded: "Loaded on vessel",
};
export const COMPLIANCE_STAGE_TONES: Record<ComplianceStage, Tone> = {
  not_declared: "neutral",
  declared: "info",
  action_needed: "danger",
  duty_paid: "info",
  customs_released: "success",
  port_released: "success",
  gated_in: "success",
  gated_out: "success",
  loaded: "success",
};

/** Release dates shown for each direction, in process order. */
export const CLEARANCE_FIELDS = {
  import: [
    ["customs_released_on", "Customs release"],
    ["port_charges_paid_on", "Port / terminal charges paid"],
    ["delivery_order_on", "Delivery order received"],
    ["terminal_released_on", "Released by terminal"],
    ["gate_out_on", "Gated out"],
  ],
  export: [
    ["gate_in_on", "Gated in at terminal"],
    ["customs_released_on", "Customs release (export)"],
    ["port_charges_paid_on", "Port / terminal charges paid"],
    ["loaded_on", "Loaded on vessel"],
  ],
} as const;
export type ClearanceField =
  | "customs_released_on"
  | "port_charges_paid_on"
  | "delivery_order_on"
  | "terminal_released_on"
  | "gate_out_on"
  | "gate_in_on"
  | "loaded_on";

export function labelOf<T extends string>(labels: Record<T, string>, value: string | null | undefined): string {
  if (!value) return "—";
  return (labels as Record<string, string>)[value] ?? value;
}
