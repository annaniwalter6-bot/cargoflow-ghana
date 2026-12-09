"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { appOrigin } from "@/lib/app-origin";
import { getAuthContext, isPlatformAdmin } from "@/lib/auth/context";
import { requireStaff } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { sanitizeNext } from "@/lib/auth/routes";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import {
  clientInviteSchema,
  companySchema,
  companyStatusSchema,
  isInvitationToken,
  memberRoleSchema,
  memberStatusSchema,
  portalUserStatusSchema,
  signupSchema,
  staffInviteSchema,
  type InviteState,
} from "./schemas";

type DbError = { code?: string; message?: string } | null;

/** Our RPCs and guards raise plain-language messages for these codes; anything else stays generic. */
function dbMessage(error: DbError, fallback: string): string {
  if (error?.message && ["42501", "23514", "P0002", "22023", "23505"].includes(error.code ?? "")) return error.message;
  return fallback;
}

const raw = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

// ---------------------------------------------------------------------------
// Sign-up and company creation
// ---------------------------------------------------------------------------
export async function signupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData, ["fullName", "email"]);
  const parsed = signupSchema.safeParse({
    fullName: formString(formData, "fullName"),
    email: formString(formData, "email"),
    password: raw(formData, "password"),
    confirmPassword: raw(formData, "confirmPassword"),
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);

  const next = sanitizeNext(formString(formData, "next"), "/onboarding");
  const origin = await appOrigin();
  if (!origin) {
    console.error("NEXT_PUBLIC_APP_URL is required for sign-up emails in production");
    return errorState("Sign-up is temporarily unavailable. Please try again later.", undefined, values);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    console.error("signUp failed:", error.status, error.code);
    if (error.code === "signup_disabled") return errorState("New sign-ups are not open yet. Please try again later.", undefined, values);
    if (error.code === "weak_password") return errorState("Please correct the highlighted fields.", { password: "Choose a stronger password" }, values);
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return errorState("Too many attempts. Please wait a few minutes and try again.", undefined, values);
    }
    return errorState("We could not create your account. Please try again.", undefined, values);
  }

  // Email confirmation off (local development): the user is signed in already.
  if (data.session) redirect(next);
  // Same message whether or not the address was already registered (no account enumeration).
  return successState(
    `Check ${parsed.data.email} for a confirmation link. Open it on this device to continue setting up your account.`,
  );
}

export async function createCompanyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData, ["name", "phone", "address", "tin"]);
  const parsed = companySchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);

  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "no_access" || ctx.workspace) redirect("/dashboard");

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_my_company", {
    p_name: parsed.data.name,
    p_phone: parsed.data.phone || undefined,
    p_address: parsed.data.address || undefined,
    p_tin: parsed.data.tin || undefined,
  });
  if (error) return errorState(dbMessage(error, "We could not create your company. Please try again."), undefined, values);
  redirect("/no-access");
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------
export async function acceptInvitationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const token = formString(formData, "token");
  if (!isInvitationToken(token)) return errorState("This invitation link is not valid.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) return errorState(dbMessage(error, "We could not accept the invitation. Please try again."));
  const kind = (data as { kind?: string } | null)?.kind;
  redirect(kind === "client" ? "/portal" : "/dashboard");
}

async function invitationLink(token: string): Promise<string | null> {
  const origin = await appOrigin();
  return origin ? `${origin}/invite/${token}` : null;
}

export async function inviteStaffAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const ctx = await requireStaff();
  if (!hasPermission(ctx.permissions, "members.manage")) return errorState("You do not have permission to invite staff.");
  const values = formValues(formData, ["email", "role"]);
  const parsed = staffInviteSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);

  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("create_invitation", {
    p_company_id: ctx.company.id,
    p_kind: "staff",
    p_email: parsed.data.email,
    p_role_key: parsed.data.role,
  });
  if (error || !token) return errorState(dbMessage(error, "We could not create the invitation. Please try again."), undefined, values);
  const link = await invitationLink(token);
  if (!link) return errorState("Invitation links need NEXT_PUBLIC_APP_URL to be configured.", undefined, values);

  revalidatePath("/admin");
  return { status: "success", message: `Invitation created for ${parsed.data.email}. Send them this link — it works once and expires in 7 days.`, link };
}

export async function inviteClientAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const ctx = await requireStaff();
  if (!hasPermission(ctx.permissions, "clients.portal_manage")) return errorState("You do not have permission to give clients portal access.");
  const values = formValues(formData, ["clientId", "email"]);
  const parsed = clientInviteSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);

  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("create_invitation", {
    p_company_id: ctx.company.id,
    p_kind: "client",
    p_email: parsed.data.email,
    p_client_id: parsed.data.clientId,
  });
  if (error || !token) return errorState(dbMessage(error, "We could not create the invitation. Please try again."), undefined, values);
  const link = await invitationLink(token);
  if (!link) return errorState("Invitation links need NEXT_PUBLIC_APP_URL to be configured.", undefined, values);

  revalidatePath(`/clients/${parsed.data.clientId}`);
  return { status: "success", message: `Portal invitation created for ${parsed.data.email}. Send them this link — it works once and expires in 7 days.`, link };
}

export async function revokeInvitationAction(formData: FormData): Promise<ActionState> {
  await requireStaff();
  const id = formString(formData, "invitationId");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorState("Invitation not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_invitation_id: id });
  if (error) return errorState(dbMessage(error, "We could not withdraw the invitation."));
  const clientId = formString(formData, "clientId");
  revalidatePath(/^[0-9a-f-]{36}$/i.test(clientId) ? `/clients/${clientId}` : "/admin");
  return successState("Invitation withdrawn.");
}

// ---------------------------------------------------------------------------
// Team members
// ---------------------------------------------------------------------------
export async function changeMemberRoleAction(formData: FormData): Promise<ActionState> {
  const ctx = await requireStaff();
  if (!hasPermission(ctx.permissions, "members.manage")) return errorState("You do not have permission to change roles.");
  const parsed = memberRoleSchema.safeParse({ memberId: formString(formData, "memberId"), role: formString(formData, "role") });
  if (!parsed.success) return errorState("Choose a role.");

  const supabase = await createClient();
  const { data: role } = await supabase.from("roles").select("id").eq("key", parsed.data.role).eq("is_client", false).maybeSingle();
  if (!role) return errorState("Choose a role.");
  const { data, error } = await supabase
    .from("company_members")
    .update({ role_id: role.id })
    .eq("id", parsed.data.memberId)
    .eq("company_id", ctx.company.id)
    .select("id");
  if (error) return errorState(dbMessage(error, "We could not change the role."));
  if (!data?.length) return errorState("Team member not found.");
  revalidatePath("/admin");
  return successState("Role updated.");
}

export async function setMemberStatusAction(formData: FormData): Promise<ActionState> {
  const ctx = await requireStaff();
  if (!hasPermission(ctx.permissions, "members.manage")) return errorState("You do not have permission to change team members.");
  const parsed = memberStatusSchema.safeParse({ memberId: formString(formData, "memberId"), status: formString(formData, "status") });
  if (!parsed.success) return errorState("Team member not found.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_members")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.memberId)
    .eq("company_id", ctx.company.id)
    .select("id");
  if (error) return errorState(dbMessage(error, "We could not update the team member."));
  if (!data?.length) return errorState("Team member not found.");
  revalidatePath("/admin");
  return successState(parsed.data.status === "active" ? "Access restored." : "Access suspended.");
}

export async function setPortalUserStatusAction(formData: FormData): Promise<ActionState> {
  const ctx = await requireStaff();
  if (!hasPermission(ctx.permissions, "clients.portal_manage")) return errorState("You do not have permission to manage portal access.");
  const parsed = portalUserStatusSchema.safeParse({
    clientId: formString(formData, "clientId"),
    portalUserId: formString(formData, "portalUserId"),
    status: formString(formData, "status"),
  });
  if (!parsed.success) return errorState("Portal account not found.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("client_portal_users")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.portalUserId)
    .eq("client_id", parsed.data.clientId)
    .eq("company_id", ctx.company.id)
    .select("id");
  if (error) return errorState(dbMessage(error, "We could not update portal access."));
  if (!data?.length) return errorState("Portal account not found.");
  revalidatePath(`/clients/${parsed.data.clientId}`);
  return successState(parsed.data.status === "active" ? "Portal access restored." : "Portal access suspended.");
}

// ---------------------------------------------------------------------------
// Platform console
// ---------------------------------------------------------------------------
export async function setCompanyStatusAction(formData: FormData): Promise<ActionState> {
  if (!(await isPlatformAdmin())) return errorState("Platform administrators only.");
  const parsed = companyStatusSchema.safeParse({
    companyId: formString(formData, "companyId"),
    status: formString(formData, "status"),
    reason: formString(formData, "reason"),
  });
  if (!parsed.success) return errorState(Object.values(zodFieldErrors(parsed.error))[0] ?? "Check the form.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_set_company_status", {
    p_company_id: parsed.data.companyId,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason || undefined,
  });
  if (error) return errorState(dbMessage(error, "We could not update the company."));
  revalidatePath("/platform");
  return successState(parsed.data.status === "active" ? "Company approved." : "Company suspended.");
}
