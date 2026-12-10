import "server-only";

import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** Records an auth event against the user's company (if any). Never throws. */
export async function auditAuthEvent(supabase: ServerSupabase, userId: string, action: string) {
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

