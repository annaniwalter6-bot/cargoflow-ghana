import "server-only";

import { cache } from "react";

import type { RoleKey } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export type AuthProfile = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
};

export type StaffContext = {
  status: "staff";
  userId: string;
  profile: AuthProfile;
  company: { id: string; name: string };
  role: { key: RoleKey; name: string };
  permissions: string[];
};

export type ClientContext = {
  status: "client";
  userId: string;
  profile: AuthProfile;
  company: { id: string; name: string };
  clientIds: string[];
};

/** A staff workspace that exists but is not usable yet (or any more). */
export type InactiveWorkspace = {
  companyName: string;
  companyStatus: "pending" | "suspended" | "active";
  membershipStatus: string;
  reason: string | null;
};

export type AuthContext =
  | { status: "anonymous" }
  /**
   * Signed in but without an active staff membership or portal link (or the
   * account is deactivated). `workspace` is set when the user belongs to a
   * company that is awaiting approval or suspended, or was suspended from it.
   */
  | { status: "no_access"; userId: string; profile: AuthProfile | null; workspace: InactiveWorkspace | null }
  | StaffContext
  | ClientContext;

/**
 * Resolves who the caller is and what they may do. Runs once per request.
 *
 * Identity comes from `auth.getUser()` (validated by the Auth server — not the
 * unverified cookie). All lookups run with the user's own JWT, so they are
 * themselves subject to RLS.
 */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) return { status: "anonymous" };
  const userId = userData.user.id;

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("id, email, full_name, phone, is_active")
    .eq("id", userId)
    .maybeSingle();

  const profile: AuthProfile | null = profileRow
    ? {
        id: profileRow.id,
        email: profileRow.email,
        fullName: profileRow.full_name,
        phone: profileRow.phone,
        isActive: profileRow.is_active,
      }
    : null;

  if (!profile || !profile.isActive) return { status: "no_access", userId, profile, workspace: null };

  // Staff membership (first active one; multi-company switching comes later).
  const { data: membership } = await supabase
    .from("company_members")
    .select("company_id, role_id, companies(id, name), roles(key, name)")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membership?.companies && membership.roles) {
    const { data: perms } = await supabase
      .from("role_permissions")
      .select("permission_key")
      .eq("role_id", membership.role_id);

    return {
      status: "staff",
      userId,
      profile,
      company: { id: membership.companies.id, name: membership.companies.name },
      role: { key: membership.roles.key as RoleKey, name: membership.roles.name },
      permissions: (perms ?? []).map((p) => p.permission_key),
    };
  }

  // Client portal link. `client_portal_users` only has a composite FK to
  // `clients(id, company_id)` (no direct FK to `companies`), so PostgREST can't
  // embed `companies` here; look the company up separately. RLS lets a portal
  // user read their own company row via `app.is_portal_user_of_company`.
  const { data: portal } = await supabase
    .from("client_portal_users")
    .select("company_id, client_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true });

  const first = portal?.[0];
  if (first) {
    const { data: company } = await supabase
      .from("companies")
      .select("id, name")
      .eq("id", first.company_id)
      .maybeSingle();

    if (company) {
      return {
        status: "client",
        userId,
        profile,
        company: { id: company.id, name: company.name },
        // A portal user is scoped to one company; never mix in other tenants' links.
        clientIds: (portal ?? [])
          .filter((p) => p.company_id === first.company_id)
          .map((p) => p.client_id),
      };
    }
  }

  // Companies that are pending approval or suspended grant nothing (RLS); this
  // definer RPC tells the user which state they are in.
  const { data: ws } = await supabase.rpc("my_workspace_status");
  const row = ws?.[0];
  const workspace: InactiveWorkspace | null = row
    ? {
        companyName: row.company_name,
        companyStatus: row.company_status as InactiveWorkspace["companyStatus"],
        membershipStatus: row.membership_status,
        reason: row.status_reason ?? null,
      }
    : null;
  return { status: "no_access", userId, profile, workspace };
});

/** Is the signed-in user a CargoFlow platform administrator? (DB-checked.) */
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("am_i_platform_admin");
  return data === true;
});

/** Fire-and-forget audit event for the current user's company (never throws). */
export async function logAuditEvent(
  companyId: string,
  action: string,
  metadata: Record<string, string | number | boolean | null> = {},
): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.rpc("log_audit_event", {
      p_company_id: companyId,
      p_action: action,
      p_metadata: metadata,
    });
  } catch {
    // Auditing must never break the user flow; failures surface in server logs.
    console.error("audit event failed", action);
  }
}
