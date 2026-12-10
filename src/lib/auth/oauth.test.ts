import { describe, expect, it } from "vitest";

import { LOGIN_ERRORS, isGoogleSignInEnabled, oauthCallbackUrl } from "./oauth";

describe("Google sign-in helpers", () => {
  it("returns to our callback with a safe next path", () => {
    expect(oauthCallbackUrl("https://app.example.com/", "/invite/abc")).toBe("https://app.example.com/auth/callback?next=%2Finvite%2Fabc");
    expect(oauthCallbackUrl("https://app.example.com", undefined)).toBe("https://app.example.com/auth/callback?next=%2Fdashboard");
    expect(oauthCallbackUrl("https://app.example.com", null, "/onboarding")).toBe("https://app.example.com/auth/callback?next=%2Fonboarding");
  });

  it("never sends users to another site after sign-in", () => {
    expect(oauthCallbackUrl("https://app.example.com", "https://evil.example")).toContain("next=%2Fdashboard");
    expect(oauthCallbackUrl("https://app.example.com", "//evil.example")).toContain("next=%2Fdashboard");
    expect(oauthCallbackUrl("https://app.example.com", "/auth/callback")).toContain("next=%2Fdashboard");
  });

  it("is off unless explicitly enabled", () => {
    expect(isGoogleSignInEnabled({})).toBe(false);
    expect(isGoogleSignInEnabled({ AUTH_GOOGLE_ENABLED: "1" })).toBe(false);
    expect(isGoogleSignInEnabled({ AUTH_GOOGLE_ENABLED: "true" })).toBe(true);
  });

  it("explains every sign-in error code", () => {
    expect(Object.keys(LOGIN_ERRORS).sort()).toEqual(["link_invalid", "oauth_failed", "oauth_unavailable"]);
  });
});
