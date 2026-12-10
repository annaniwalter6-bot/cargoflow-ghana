import { NextResponse, type NextRequest } from "next/server";

import { auditAuthEvent } from "@/features/auth/audit";
import { sanitizeNext } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/server";

/**
 * Completes Supabase PKCE flows: password recovery links and "Continue with
 * Google". Exchanges the one-time `code` for a session cookie, then redirects
 * to a sanitised path. A provider error (e.g. the user cancelled at Google)
 * returns to the sign-in page with a plain message.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = sanitizeNext(searchParams.get("next"));

  if (searchParams.get("error")) {
    return NextResponse.redirect(new URL("/login?error=oauth_failed", origin));
  }

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const provider = data.user?.app_metadata?.provider;
      if (data.user && provider && provider !== "email") {
        await auditAuthEvent(supabase, data.user.id, `auth.login_${String(provider).replace(/[^a-z0-9_]/gi, "").slice(0, 20)}`);
      }
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  return NextResponse.redirect(new URL("/login?error=link_invalid", origin));
}
