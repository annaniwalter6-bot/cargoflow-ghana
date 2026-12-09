import { describe, expect, it } from "vitest";

import {
  clientInviteSchema,
  companySchema,
  companyStatusSchema,
  isInvitationToken,
  memberRoleSchema,
  signupSchema,
  STAFF_ROLES,
  staffInviteSchema,
} from "./schemas";

const UUID = "0b9d7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";

describe("signupSchema", () => {
  const ok = { fullName: "Ama Mensah", email: " Ama@Example.COM ", password: "Harbour2026x", confirmPassword: "Harbour2026x" };

  it("accepts a valid sign-up and normalises the email", () => {
    const r = signupSchema.safeParse(ok);
    expect(r.success).toBe(true);
    expect(r.success && r.data.email).toBe("ama@example.com");
  });

  it("enforces the password policy and confirmation", () => {
    expect(signupSchema.safeParse({ ...ok, password: "short", confirmPassword: "short" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...ok, confirmPassword: "Harbour2026y" }).success).toBe(false);
  });

  it("requires a name and a valid email", () => {
    expect(signupSchema.safeParse({ ...ok, fullName: "A" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...ok, email: "not-an-email" }).success).toBe(false);
  });
});

describe("companySchema", () => {
  it("needs only a name", () => {
    expect(companySchema.safeParse({ name: "Tema Freight Ltd", phone: "", address: "", tin: "" }).success).toBe(true);
    expect(companySchema.safeParse({ name: " x ", phone: "", address: "", tin: "" }).success).toBe(false);
  });

  it("validates the phone number when given", () => {
    expect(companySchema.safeParse({ name: "Tema Freight", phone: "+233 24 000 0000", address: "", tin: "" }).success).toBe(true);
    expect(companySchema.safeParse({ name: "Tema Freight", phone: "call me", address: "", tin: "" }).success).toBe(false);
  });
});

describe("invitations", () => {
  it("offers every staff role but never the client role", () => {
    expect(STAFF_ROLES.map((r) => r.key)).toContain("super_admin");
    expect(STAFF_ROLES.map((r) => r.key)).not.toContain("client");
    expect(STAFF_ROLES).toHaveLength(8);
  });

  it("validates staff invitations", () => {
    expect(staffInviteSchema.safeParse({ email: "new@co.gh", role: "accountant" }).success).toBe(true);
    expect(staffInviteSchema.safeParse({ email: "new@co.gh", role: "client" }).success).toBe(false);
    expect(staffInviteSchema.safeParse({ email: "new@co.gh", role: "" }).success).toBe(false);
    expect(memberRoleSchema.safeParse({ memberId: UUID, role: "client" }).success).toBe(false);
  });

  it("validates client invitations", () => {
    expect(clientInviteSchema.safeParse({ clientId: UUID, email: "buyer@client.com" }).success).toBe(true);
    expect(clientInviteSchema.safeParse({ clientId: "abc", email: "buyer@client.com" }).success).toBe(false);
  });

  it("recognises only well-formed tokens", () => {
    expect(isInvitationToken("a".repeat(64))).toBe(true);
    expect(isInvitationToken("A".repeat(64))).toBe(false);
    expect(isInvitationToken("a".repeat(63))).toBe(false);
    expect(isInvitationToken("../../etc")).toBe(false);
  });
});

describe("companyStatusSchema", () => {
  it("needs a reason to suspend but not to approve", () => {
    expect(companyStatusSchema.safeParse({ companyId: UUID, status: "active", reason: "" }).success).toBe(true);
    expect(companyStatusSchema.safeParse({ companyId: UUID, status: "suspended", reason: "" }).success).toBe(false);
    expect(companyStatusSchema.safeParse({ companyId: UUID, status: "suspended", reason: "Unpaid" }).success).toBe(true);
    expect(companyStatusSchema.safeParse({ companyId: UUID, status: "pending", reason: "" }).success).toBe(false);
  });
});
