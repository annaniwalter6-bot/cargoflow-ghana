import { sanitizeNext } from "./routes";

/** Sign-in providers offered next to email and password. */
export const OAUTH_PROVIDERS = ["google"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

/**
 * Where the provider sends the user back: our PKCE callback, carrying a
 * sanitised `next` path (never an absolute URL or another site).
 */
export function oauthCallbackUrl(origin: string, next: string | null | undefined, fallback = "/dashboard"): string {
  const safe = sanitizeNext(next, fallback);
  return `${origin.replace(/\/$/, "")}/auth/callback?next=${encodeURIComponent(safe)}`;
}

/** Login page messages for `?error=` codes set by the sign-in flows. */
export const LOGIN_ERRORS: Record<string, string> = {
  link_invalid: "That link is invalid or has expired. Request a new one below.",
  oauth_failed: "Google sign-in did not complete. Try again, or sign in with your email and password.",
  oauth_unavailable: "Google sign-in is not available right now. Please sign in with your email and password.",
};

/** True when Google sign-in has been configured for this deployment (server-side flag). */
export function isGoogleSignInEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.AUTH_GOOGLE_ENABLED === "true";
}
