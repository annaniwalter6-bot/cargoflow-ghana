import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isSupabaseConfigured, getPublicEnv } from "@/lib/env/public";
import type { Database } from "@/types/database";

/**
 * Refreshes the Supabase auth session on every matched request and forwards the
 * updated cookies. Route-level authorization is added in Phase 1; the
 * definitive access control always remains in PostgreSQL RLS.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production") {
      // Fail closed in production: misconfiguration must never silently disable auth.
      return new NextResponse("Service misconfigured", { status: 500 });
    }
    return response;
  }

  const env = getPublicEnv();
  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Do not run code between client creation and this call: it validates the
  // JWT and triggers a token refresh when needed.
  await supabase.auth.getClaims();

  return response;
}
