import { describe, expect, it } from "vitest";

import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  passwordSchema,
  profileSchema,
  resetPasswordSchema,
} from "./schemas";

describe("passwordSchema (mirrors Supabase Auth policy)", () => {
  it("accepts 10+ characters with lower, upper and a digit", () => {
    expect(passwordSchema.safeParse("Harbour2026").success).toBe(true);
  });

  it.each([
    ["too short", "Abcdef123"],
    ["no upper-case", "harbour2026"],
    ["no lower-case", "HARBOUR2026"],
    ["no digit", "HarbourTema"],
    ["too long", `Aa1${"x".repeat(126)}`],
  ])("rejects a password that is %s", (_label, value) => {
    expect(passwordSchema.safeParse(value).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("normalises the email and does not enforce complexity at sign-in", () => {
    const parsed = loginSchema.parse({ email: "  Ama@Example.COM ", password: "x" });
    expect(parsed).toEqual({ email: "ama@example.com", password: "x" });
  });

  it("requires a valid email and a password", () => {
    const result = loginSchema.safeParse({ email: "not-an-email", password: "" });
    expect(result.success).toBe(false);
    const fields = result.error?.issues.map((i) => i.path[0]);
    expect(fields).toContain("email");
    expect(fields).toContain("password");
  });
});

describe("forgotPasswordSchema", () => {
  it("requires a valid email", () => {
    expect(forgotPasswordSchema.safeParse({ email: "kofi@example.com" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "kofi" }).success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  it("requires matching passwords", () => {
    expect(resetPasswordSchema.safeParse({ password: "Harbour2026", confirmPassword: "Harbour2026" }).success).toBe(true);
    const mismatch = resetPasswordSchema.safeParse({ password: "Harbour2026", confirmPassword: "Harbour2027" });
    expect(mismatch.success).toBe(false);
    expect(mismatch.error?.issues[0]?.path).toEqual(["confirmPassword"]);
  });
});

describe("changePasswordSchema", () => {
  it("rejects reusing the current password", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "Harbour2026",
      password: "Harbour2026",
      confirmPassword: "Harbour2026",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path[0] === "password")).toBe(true);
  });

  it("accepts a new, valid, confirmed password", () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: "OldHarbour1", password: "NewHarbour2", confirmPassword: "NewHarbour2" })
        .success,
    ).toBe(true);
  });
});

describe("profileSchema", () => {
  it("trims the name and accepts an empty phone", () => {
    expect(profileSchema.parse({ fullName: "  Ama Mensah ", phone: "" })).toEqual({ fullName: "Ama Mensah", phone: "" });
  });

  it.each(["+233 24 123 4567", "(030) 221-0000", "0244123456"])("accepts phone %s", (phone) => {
    expect(profileSchema.safeParse({ fullName: "Ama", phone }).success).toBe(true);
  });

  it.each(["abc", "12", "+233-<script>"])("rejects phone %s", (phone) => {
    expect(profileSchema.safeParse({ fullName: "Ama", phone }).success).toBe(false);
  });

  it("requires a name of at least 2 characters", () => {
    expect(profileSchema.safeParse({ fullName: " A ", phone: "" }).success).toBe(false);
  });
});
