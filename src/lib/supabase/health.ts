import "server-only";

import { getPublicEnv, isSupabaseConfigured } from "@/lib/env/public";

export type SupabaseHealth =
  | { status: "not_configured" }
  | { status: "reachable"; authVersion: string | null; latencyMs: number }
  | { status: "unreachable"; reason: string };

/**
 * Performs a real request against the Supabase Auth health endpoint.
 * Reports exactly what happened — never assumes connectivity.
 */
export async function checkSupabaseHealth(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 3000,
): Promise<SupabaseHealth> {
  if (!isSupabaseConfigured()) return { status: "not_configured" };

  const env = getPublicEnv();
  const started = Date.now();
  try {
    const res = await fetchImpl(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { status: "unreachable", reason: `HTTP ${res.status}` };
    const body = (await res.json().catch(() => null)) as { version?: unknown } | null;
    return {
      status: "reachable",
      authVersion: typeof body?.version === "string" ? body.version : null,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? `Timed out after ${timeoutMs} ms`
        : "Network error";
    return { status: "unreachable", reason };
  }
}
