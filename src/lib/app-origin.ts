import "server-only";

import { headers } from "next/headers";

import { getPublicEnv } from "@/lib/env/public";

/**
 * Absolute origin used in links we hand out (password reset, invitations).
 * Without NEXT_PUBLIC_APP_URL the request host is trusted only outside
 * production: Host-header injection could otherwise poison the links.
 */
export async function appOrigin(): Promise<string | null> {
  const configured = getPublicEnv().NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") return null;
  const h = await headers();
  const host = h.get("host");
  return host ? `http://${host}` : null;
}
