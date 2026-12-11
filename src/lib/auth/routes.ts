/**
 * Pure routing rules shared by the proxy and server code (unit-tested).
 */

/** Paths reachable without a session. Everything else requires sign-in. */
const PUBLIC_EXACT = new Set(["/login", "/forgot-password", "/signup"]);
/**
 * `/invite/<token>` shows what a shareable invitation link is for before sign-in.
 * `/api/cron/` is called by the scheduler and checks its own secret.
 */
const PUBLIC_PREFIXES = ["/auth/", "/invite/", "/api/cron/"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

/** Pages a signed-in user is bounced away from (they are already signed in). */
export function isGuestOnlyPath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/forgot-password" || pathname === "/signup";
}

export type RouteDecision =
  | { action: "allow" }
  | { action: "redirect"; to: string };

export function decideRoute(pathname: string, isAuthenticated: boolean): RouteDecision {
  if (!isAuthenticated && !isPublicPath(pathname)) {
    const next = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return { action: "redirect", to: `/login${next}` };
  }
  if (isAuthenticated && isGuestOnlyPath(pathname)) {
    return { action: "redirect", to: "/dashboard" };
  }
  return { action: "allow" };
}

/**
 * Open-redirect protection: only same-site relative paths are accepted.
 * Rejects absolute URLs, protocol-relative URLs (//evil.com), backslash tricks
 * and control characters.
 */
export function sanitizeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\\]/.test(next)) return fallback;
  if (next.startsWith("/login") || next.startsWith("/auth/")) return fallback;
  return next;
}
