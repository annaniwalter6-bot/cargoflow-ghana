"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { getPublicEnv } from "@/lib/env/public";
import { errorState, formString, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { sanitizeNext } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/server";

import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  profileSchema,
  resetPasswordSchema,
} from "./schemas";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** Records an auth event against the user's company (if any). Never throws. */
async function auditAuthEvent(supabase: ServerSupabase, userId: string, action: string) {
  try {
    const { data: member } = await supabase
      .from("company_members")
      .select("company_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    let companyId = member?.company_id;
    if (!companyId) {
      const { data: portal } = await supabase
        .from("client_portal_users")
        .select("company_id")
        .eq("user_id", userId)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();
      companyId = portal?.company_id;
    }
    if (companyId) {
      await supabase.rpc("log_audit_event", { p_company_id: companyId, p_action: action });
    }
  } catch {
    console.error("audit event failed:", action);
  }
}

async function appOrigin(): Promise<string | null> {
  const configured = getPublicEnv().NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/$/, "");
  // Without a configured URL, only trust the request host outside production
  // (Host-header injection could otherwise poison password-reset links).
  if (process.env.NODE_ENV === "production") return null;
  const h = await headers();
  const host = h.get("host");
  return host ? `http://${host}` : null;
}

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = loginSchema.safeParse({
    email: formString(formData, "email"),
    password: typeof formData.get("password") === "string" ? (formData.get("password") as string) : "",
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    // Same message for unknown user / wrong password: no account enumeration.
    return errorState("Invalid email or password.");
  }

  await auditAuthEvent(supabase, data.user.id, "auth.login");
  redirect(sanitizeNext(formString(formData, "next")));
}

export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) await auditAuthEvent(supabase, data.user.id, "auth.logout");
  await supabase.auth.signOut();
  redirect("/login");
}

const FORGOT_MESSAGE =
  "If an account exists for that email, we have sent a link to reset your password. The link expires soon.";

export async function forgotPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = forgotPasswordSchema.safeParse({ email: formString(formData, "email") });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));

  const origin = await appOrigin();
  if (!origin) {
    console.error("NEXT_PUBLIC_APP_URL is required to send password reset emails in production");
    return errorState("Password reset is temporarily unavailable. Please contact your administrator.");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
  });
  // Log provider errors server-side but never reveal whether the account exists.
  if (error) console.error("resetPasswordForEmail failed:", error.status, error.code);

  return successState(FORGOT_MESSAGE);
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = resetPasswordSchema.safeParse({
    password: typeof formData.get("password") === "string" ? formData.get("password") : "",
    confirmPassword: typeof formData.get("confirmPassword") === "string" ? formData.get("confirmPassword") : "",
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return errorState("This reset link is invalid or has expired. Please request a new one.");
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return errorState(error.message || "Could not update the password. Please try again.");

  await auditAuthEvent(supabase, userData.user.id, "auth.password_reset");
  // Invalidate every other session after a password reset.
  await supabase.auth.signOut({ scope: "others" });
  redirect("/dashboard");
}

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = profileSchema.safeParse({
    fullName: formString(formData, "fullName"),
    phone: formString(formData, "phone"),
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");

  // RLS + column grants restrict this to the caller's own name/phone.
  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, phone: parsed.data.phone || null })
    .eq("id", userData.user.id)
    .select("id");
  if (error || !data || data.length === 0) return errorState("Could not update your profile. Please try again.");

  await auditAuthEvent(supabase, userData.user.id, "app.profile_updated");
  revalidatePath("/", "layout");
  return successState("Profile updated.");
}

export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const raw = (k: string) => (typeof formData.get(k) === "string" ? (formData.get(k) as string) : "");
  const parsed = changePasswordSchema.safeParse({
    currentPassword: raw("currentPassword"),
    password: raw("password"),
    confirmPassword: raw("confirmPassword"),
  });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user?.email) redirect("/login");

  // Re-authenticate: a stolen session alone must not be able to change the password.
  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email: userData.user.email,
    password: parsed.data.currentPassword,
  });
  if (reauthError) return errorState("Please correct the highlighted fields.", { currentPassword: "Current password is incorrect" });

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return errorState(error.message || "Could not change the password. Please try again.");

  await auditAuthEvent(supabase, userData.user.id, "auth.password_changed");
  await supabase.auth.signOut({ scope: "others" });
  return successState("Password changed. Other devices have been signed out.");
}
