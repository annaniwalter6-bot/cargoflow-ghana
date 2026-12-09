import { describe, expect, it } from "vitest";

import { decideRoute, isGuestOnlyPath, isPublicPath, sanitizeNext } from "./routes";

describe("isPublicPath", () => {
  it.each(["/login", "/forgot-password", "/signup", "/auth/callback", "/auth/anything", "/invite/abc123"])("treats %s as public", (p) => {
    expect(isPublicPath(p)).toBe(true);
  });

  it.each(["/", "/dashboard", "/clients", "/portal", "/reset-password", "/profile", "/no-access", "/login/extra", "/authx", "/invite", "/invitex", "/onboarding", "/platform", "/signup/extra"])(
    "requires a session for %s",
    (p) => {
      expect(isPublicPath(p)).toBe(false);
    },
  );
});

describe("isGuestOnlyPath", () => {
  it("bounces signed-in users only from sign-in pages", () => {
    expect(isGuestOnlyPath("/login")).toBe(true);
    expect(isGuestOnlyPath("/forgot-password")).toBe(true);
    expect(isGuestOnlyPath("/signup")).toBe(true);
    // Invitations must open for signed-in users too (they accept there).
    expect(isGuestOnlyPath("/invite/abc123")).toBe(false);
    // Reset happens while signed in via the recovery session.
    expect(isGuestOnlyPath("/reset-password")).toBe(false);
    expect(isGuestOnlyPath("/auth/callback")).toBe(false);
  });
});

describe("decideRoute", () => {
  it("redirects anonymous users to /login with the original path as next", () => {
    expect(decideRoute("/dashboard", false)).toEqual({ action: "redirect", to: "/login?next=%2Fdashboard" });
    expect(decideRoute("/clients/new", false)).toEqual({ action: "redirect", to: "/login?next=%2Fclients%2Fnew" });
  });

  it("does not add next for the root path", () => {
    expect(decideRoute("/", false)).toEqual({ action: "redirect", to: "/login" });
  });

  it("allows anonymous users on public paths", () => {
    expect(decideRoute("/login", false)).toEqual({ action: "allow" });
    expect(decideRoute("/auth/callback", false)).toEqual({ action: "allow" });
  });

  it("sends signed-in users away from guest-only pages", () => {
    expect(decideRoute("/login", true)).toEqual({ action: "redirect", to: "/dashboard" });
    expect(decideRoute("/forgot-password", true)).toEqual({ action: "redirect", to: "/dashboard" });
  });

  it("allows signed-in users elsewhere (role checks happen on the server)", () => {
    expect(decideRoute("/dashboard", true)).toEqual({ action: "allow" });
    expect(decideRoute("/portal", true)).toEqual({ action: "allow" });
    expect(decideRoute("/reset-password", true)).toEqual({ action: "allow" });
  });
});

describe("sanitizeNext (open-redirect protection)", () => {
  it("keeps same-site relative paths", () => {
    expect(sanitizeNext("/clients")).toBe("/clients");
    expect(sanitizeNext("/clients?status=active&q=acme")).toBe("/clients?status=active&q=acme");
    expect(sanitizeNext("/reset-password")).toBe("/reset-password");
  });

  it("falls back for empty values", () => {
    expect(sanitizeNext(undefined)).toBe("/dashboard");
    expect(sanitizeNext(null)).toBe("/dashboard");
    expect(sanitizeNext("")).toBe("/dashboard");
    expect(sanitizeNext("", "/portal")).toBe("/portal");
  });

  it.each([
    "https://evil.com",
    "http://evil.com/dashboard",
    "javascript:alert(1)",
    "evil.com",
    "//evil.com",
    "//evil.com/dashboard",
    "/\\evil.com",
    "/\\/evil.com",
    "/foo\\bar",
    "/\tevil",
    "/dash\nboard",
    "/login",
    "/login?next=//evil.com",
    "/auth/callback?next=//evil.com",
  ])("rejects %j", (value) => {
    expect(sanitizeNext(value)).toBe("/dashboard");
  });
});
