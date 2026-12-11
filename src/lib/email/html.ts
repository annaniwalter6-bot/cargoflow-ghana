/** Small, dependency-free helpers for HTML emails (pure; unit-tested). */

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Header-safe single line (no CR/LF), trimmed to a sensible length. */
export const oneLine = (s: string, max = 120) => s.replace(/[\r\n]+/g, " ").trim().slice(0, max);

/**
 * CargoFlow email frame: navy header with the company name, white card, footer.
 * `bodyHtml` must already be escaped.
 */
export function emailShell({ title, companyName, bodyHtml, footer }: { title: string; companyName: string; bodyHtml: string; footer: string }): string {
  const e = escapeHtml;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(title)}</title></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#0b1b33;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e3e7ee;">
        <tr><td style="background:#0b1b33;padding:18px 24px;color:#ffffff;font-size:16px;font-weight:600;">CargoFlow <span style="font-weight:400;color:#9fb0c8;">· ${e(companyName)}</span></td></tr>
        <tr><td style="padding:24px 24px 8px;font-size:15px;line-height:1.55;">${bodyHtml}</td></tr>
        <tr><td style="padding:16px 24px 22px;font-size:12px;color:#8a94a6;border-top:1px solid #eef1f5;">${e(footer)}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/** Blue call-to-action button (link must be absolute). */
export function emailButton(label: string, href: string): string {
  const e = escapeHtml;
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:18px 0 6px;"><tr><td style="border-radius:8px;background:#1f5bd8;"><a href="${e(href)}" style="display:inline-block;padding:11px 20px;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;">${e(label)}</a></td></tr></table>`;
}
