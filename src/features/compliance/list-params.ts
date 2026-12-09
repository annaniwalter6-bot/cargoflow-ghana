import { sanitizeSearch } from "@/features/shipments/schemas";

import { COMPLIANCE_STAGES, type ComplianceStage } from "./constants";

/** Tiles on the Customs & Port page: each is a set of stages. */
export const STAGE_GROUPS = {
  not_declared: { label: "Not declared yet", stages: ["not_declared"] },
  with_customs: { label: "With customs", stages: ["declared", "duty_paid"] },
  action_needed: { label: "Query / rejected", stages: ["action_needed"] },
  released: { label: "Released", stages: ["customs_released", "port_released", "gated_in"] },
  done: { label: "Gated out / loaded", stages: ["gated_out", "loaded"] },
} as const satisfies Record<string, { label: string; stages: readonly ComplianceStage[] }>;
export type StageGroup = keyof typeof STAGE_GROUPS;

export interface ComplianceListParams {
  q: string;
  group: StageGroup | null;
  direction: "import" | "export" | null;
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export function parseComplianceParams(sp: Record<string, string | string[] | undefined>): ComplianceListParams {
  const group = one(sp.stage);
  const direction = one(sp.direction);
  return {
    q: sanitizeSearch(one(sp.q)),
    group: group in STAGE_GROUPS ? (group as StageGroup) : null,
    direction: direction === "import" || direction === "export" ? direction : null,
  };
}

export function complianceHref(p: Partial<ComplianceListParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.group) sp.set("stage", p.group);
  if (p.direction) sp.set("direction", p.direction);
  const s = sp.toString();
  return s ? `/compliance?${s}` : "/compliance";
}

/** Which tile a stage belongs to. */
export function groupOf(stage: string): StageGroup {
  for (const [key, g] of Object.entries(STAGE_GROUPS)) {
    if ((g.stages as readonly string[]).includes(stage)) return key as StageGroup;
  }
  return "not_declared";
}

export const ALL_STAGES: readonly string[] = COMPLIANCE_STAGES;

/** Permit needs attention: not yet approved, refused/expired, or approved but expiring within `days`. */
export function permitNeedsAttention(p: { status: string; expires_on: string | null }, today: string, days = 30): boolean {
  if (p.status === "required" || p.status === "applied" || p.status === "rejected" || p.status === "expired") return true;
  if (p.status === "approved" && p.expires_on) {
    const limit = new Date(`${today}T00:00:00Z`);
    limit.setUTCDate(limit.getUTCDate() + days);
    return p.expires_on <= limit.toISOString().slice(0, 10);
  }
  return false;
}
