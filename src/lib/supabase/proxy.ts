import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { decideRoute } from "@/lib/auth/routes";
import { getPublicEnv, isSupabaseConfigured } from "@/lib/env/public";
import type { Database } from "@/types/database";

/**
 * Refreshes the Supabase session and applies the first line of route
 * protection. This is a convenience layer: every page/action re-verifies the
 * user on the server, and PostgreSQL RLS is the definitive control.
 */
export async function updateSession(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    // Fail closed: misconfiguration must never silently disable authentication.
    return new NextResponse("Service temporarily unavailable: authentication is not configured.", {
      status: 503,
    });
  }

  let response = NextResponse.next({ request });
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

  // Validates the JWT signature and refreshes the session when needed.
  // Do not run code between client creation and this call.
  const { data } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims?.sub);

  const decision = decideRoute(request.nextUrl.pathname, isAuthenticated);
  if (decision.action === "redirect") {
    const url = request.nextUrl.clone();
    const [path, query] = decision.to.split("?");
    url.pathname = path ?? "/login";
    url.search = query ? `?${query}` : "";
    const redirectResponse = NextResponse.redirect(url);
    // Preserve any refreshed session cookies on the redirect.
    for (const cookie of response.cookies.getAll()) redirectResponse.cookies.set(cookie);
    return redirectResponse;
  }

  return response;
}
