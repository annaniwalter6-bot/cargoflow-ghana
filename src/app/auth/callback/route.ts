import { NextResponse, type NextRequest } from "next/server";

import { sanitizeNext } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/server";

/**
 * Completes Supabase PKCE flows (password recovery links). Exchanges the
 * one-time `code` for a session cookie, then redirects to a sanitised path.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = sanitizeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }

  return NextResponse.redirect(new URL("/login?error=link_invalid", origin));
}
