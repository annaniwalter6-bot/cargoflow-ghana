/**
 * Invitation email (HTML + plain text). Pure, so it can be unit-tested; every
 * value from users or companies is HTML-escaped.
 */

export interface InvitationEmailInput {
  kind: "staff" | "client";
  companyName: string;
  inviterName: string;
  inviteeEmail: string;
  link: string;
  /** Staff: the role they will have. */
  roleName?: string;
  /** Client portal: the client account they will see. */
  clientName?: string;
  expiresInDays?: number;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Header-safe single line (no CR/LF), trimmed to a sensible length. */
const oneLine = (s: string, max = 120) => s.replace(/[\r\n]+/g, " ").trim().slice(0, max);

export function invitationEmail(input: InvitationEmailInput): { subject: string; html: string; text: string } {
  const days = input.expiresInDays ?? 7;
  const company = oneLine(input.companyName);
  const inviter = oneLine(input.inviterName) || company;
  const subject =
    input.kind === "staff"
      ? oneLine(`${inviter} invited you to join ${company} on CargoFlow`, 200)
      : oneLine(`${company} invited you to your CargoFlow client portal`, 200);
  const lead =
    input.kind === "staff"
      ? `${inviter} has invited you to join ${company} on CargoFlow${input.roleName ? ` as ${input.roleName}` : ""}.`
      : `${company} has given you access to their CargoFlow client portal${input.clientName ? ` for ${input.clientName}` : ""}. You can follow your shipments, containers, documents and invoices there.`;
  const how = `Open the link, then sign in or create your account with this email address: ${input.inviteeEmail}.`;
  const expiry = `The link works once and expires in ${days} days. If you weren't expecting this invitation, you can ignore this email.`;

  const text = [lead, "", how, "", `Accept the invitation: ${input.link}`, "", expiry, "", `Sent by CargoFlow on behalf of ${company}.`].join("\n");

  const e = escapeHtml;
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#0b1b33;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e3e7ee;">
        <tr><td style="background:#0b1b33;padding:18px 24px;color:#ffffff;font-size:16px;font-weight:600;">CargoFlow <span style="font-weight:400;color:#9fb0c8;">· ${e(company)}</span></td></tr>
        <tr><td style="padding:28px 24px 8px;font-size:15px;line-height:1.55;">
          <p style="margin:0 0 14px;">${e(lead)}</p>
          <p style="margin:0 0 22px;color:#4a5568;">${e(how)}</p>
          <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:#1f5bd8;">
            <a href="${e(input.link)}" style="display:inline-block;padding:12px 22px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;">Accept invitation</a>
          </td></tr></table>
          <p style="margin:22px 0 6px;font-size:13px;color:#4a5568;">If the button doesn't work, copy this link into your browser:</p>
          <p style="margin:0 0 18px;font-size:12px;word-break:break-all;"><a href="${e(input.link)}" style="color:#1f5bd8;">${e(input.link)}</a></p>
          <p style="margin:0 0 6px;font-size:13px;color:#4a5568;">${e(expiry)}</p>
        </td></tr>
        <tr><td style="padding:16px 24px 22px;font-size:12px;color:#8a94a6;border-top:1px solid #eef1f5;">Sent by CargoFlow on behalf of ${e(company)}.</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return { subject, html, text };
}
