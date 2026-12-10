import { describe, expect, it, vi } from "vitest";

import { invitationEmail } from "./invitation-email";

vi.mock("server-only", () => ({}));

const link = "https://app.example.com/invite/" + "a".repeat(64);

describe("invitation email", () => {
  it("invites staff with their role and the link", () => {
    const m = invitationEmail({ kind: "staff", companyName: "Pincale Bridge", inviterName: "Kwabena", inviteeEmail: "ama@example.com", link, roleName: "Documentation Officer" });
    expect(m.subject).toBe("Kwabena invited you to join Pincale Bridge on CargoFlow");
    expect(m.text).toContain("as Documentation Officer");
    expect(m.text).toContain(link);
    expect(m.text).toContain("ama@example.com");
    expect(m.text).toContain("expires in 7 days");
    expect(m.html).toContain(`href="${link}"`);
    expect(m.html).toContain("Accept invitation");
  });

  it("invites a client to the portal", () => {
    const m = invitationEmail({ kind: "client", companyName: "Pincale Bridge", inviterName: "Kwabena", inviteeEmail: "buyer@client.com", link, clientName: "Asante Cocoa" });
    expect(m.subject).toBe("Pincale Bridge invited you to your CargoFlow client portal");
    expect(m.text).toContain("for Asante Cocoa");
  });

  it("escapes names in HTML and keeps the subject on one line", () => {
    const m = invitationEmail({ kind: "staff", companyName: 'Evil <script>alert("x")</script>\r\nBcc: x@y.z', inviterName: "A & B", inviteeEmail: "x@example.com", link });
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.html).toContain("A &amp; B");
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
});

describe("email configuration", () => {
  it("needs a Resend key and a sender", async () => {
    const { emailConfig } = await import("@/lib/email/resend");
    expect(emailConfig({})).toBeNull();
    expect(emailConfig({ RESEND_API_KEY: "re_123", EMAIL_FROM: "" })).toBeNull();
    expect(emailConfig({ RESEND_API_KEY: "sk_wrong", EMAIL_FROM: "a@b.co" })).toBeNull();
    expect(emailConfig({ RESEND_API_KEY: "re_123", EMAIL_FROM: "CargoFlow <no-reply@mail.mramigroupe.com>" })).toEqual({
      apiKey: "re_123",
      from: "CargoFlow <no-reply@mail.mramigroupe.com>",
    });
  });

  it("sends through Resend and never throws", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("EMAIL_FROM", "CargoFlow <no-reply@mail.mramigroupe.com>");
    const { sendEmail } = await import("@/lib/email/resend");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
    const ok = await sendEmail({ to: "ama@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi", replyTo: "boss@example.com" }, fetchMock);
    expect(ok).toEqual({ ok: true, id: "em_1" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer re_test_key" });
    expect(JSON.parse((init as RequestInit).body as string)).toMatchObject({ to: ["ama@example.com"], reply_to: "boss@example.com" });

    const rejected = await sendEmail({ to: "a@b.co", subject: "x", html: "x", text: "x" }, vi.fn().mockResolvedValue(new Response("{}", { status: 422 })));
    expect(rejected).toEqual({ ok: false, reason: "rejected" });
    const down = await sendEmail({ to: "a@b.co", subject: "x", html: "x", text: "x" }, vi.fn().mockRejectedValue(new Error("offline")));
    expect(down).toEqual({ ok: false, reason: "unreachable" });
    vi.unstubAllEnvs();
  });
});
