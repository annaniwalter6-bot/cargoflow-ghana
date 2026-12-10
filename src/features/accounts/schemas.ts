import { z } from "zod";

import { passwordSchema } from "@/features/auth/schemas";
import { ROLE_DEFS } from "@/lib/auth/rbac-catalogue";
import type { ActionState } from "@/lib/forms";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email is too long")
  .pipe(z.email("Enter a valid email address"));

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} is too long`);

export const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name").max(150, "Name is too long"),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

export const companySchema = z.object({
  name: z.string().trim().min(2, "Enter your company name").max(200, "Name is too long"),
  phone: optionalText(40, "Phone number").refine((v) => v === "" || /^\+?[\d\s()-]{6,}$/.test(v), "Enter a valid phone number"),
  address: optionalText(500, "Address"),
  tin: optionalText(40, "TIN"),
});

/** Roles that can be given to staff (never the client portal role). */
export const STAFF_ROLES = ROLE_DEFS.filter((r) => !r.isClient).map((r) => ({ key: r.key, name: r.name }));
const staffRoleSchema = z.string().refine((v) => STAFF_ROLES.some((r) => r.key === v), "Choose a role");

export const staffInviteSchema = z.object({
  email: emailSchema,
  role: staffRoleSchema,
});

export const clientInviteSchema = z.object({
  clientId: z.uuid("Choose a client"),
  email: emailSchema,
});

export const memberRoleSchema = z.object({ memberId: z.uuid(), role: staffRoleSchema });
export const memberStatusSchema = z.object({ memberId: z.uuid(), status: z.enum(["active", "suspended"]) });
export const portalUserStatusSchema = z.object({
  clientId: z.uuid(),
  portalUserId: z.uuid(),
  status: z.enum(["active", "suspended"]),
});
export const companyStatusSchema = z
  .object({ companyId: z.uuid(), status: z.enum(["active", "suspended"]), reason: z.string().trim().max(500, "Reason is too long") })
  .refine((v) => v.status === "active" || v.reason.length >= 3, { path: ["reason"], message: "Give a reason for suspending" });

/** Invitation tokens are 64 lower-case hex characters (see create_invitation()). */
export function isInvitationToken(token: string): boolean {
  return /^[0-9a-f]{64}$/.test(token);
}

export const INVITATION_STATE_MESSAGES: Record<string, string> = {
  accepted: "This invitation has already been used.",
  revoked: "This invitation was withdrawn. Ask for a new link.",
  expired: "This invitation has expired. Ask for a new link.",
  unavailable: "This company's workspace is not available at the moment.",
};

export const COMPANY_STATUS_LABELS: Record<string, string> = {
  pending: "Awaiting approval",
  active: "Active",
  suspended: "Suspended",
};
export const COMPANY_STATUS_TONES = { pending: "warning", active: "success", suspended: "danger" } as const;

/** Result of creating an invitation: the shareable link is shown once; `emailed` when it was also sent by email. */
export type InviteState = ActionState & { link?: string; emailed?: boolean };
