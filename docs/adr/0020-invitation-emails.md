# ADR 0020 — Invitation emails (Resend)

Date: 2026-12-10 · Status: proposed (awaiting owner approval)

## Context

Phase 6 shipped invitations as shareable links (owner: "email later"). On 2026-12-10 the owner asked why invitations can't go straight to the inbox and approved building it with Resend (free plan: 3,000 emails a month, 100 a day).

## Decision

- **Sender:** Resend's HTTP API from the server (`src/lib/email/resend.ts`, no new dependency). Configured by `RESEND_API_KEY` (secret, entered by the owner in Vercel) and `EMAIL_FROM` (a verified sending domain, proposed `mail.mramigroupe.com`, whose DNS is on Vercel). Errors are logged by status only, never with the key or the response body.
- **Fallback:** without both variables email is "not configured" and everything works as before (link to copy). If a send fails, the invitation still exists and the screen says so, with the link.
- **Invitations:** "Send invitation" (staff, Admin) and "Invite to portal" (client page) create the invitation and email it. The link stays copyable for WhatsApp.
  - The email shows the company, the inviter, the role or client account, the address to sign in with, a button and the plain link. All names are HTML-escaped, and the subject is kept to one line.
  - Reply-to is the inviter, so replies reach the company.
- **Send again:** pending invitations get "Send again" when email is configured.
  - It issues a fresh link through `create_invitation`, which already withdraws the earlier pending one for the same person, then emails it. The database only stores token hashes, so an old link can't be re-sent.
- **Audit:** `app.invitation_emailed` / `app.invitation_email_failed` with the kind and the address.
- No migration.

## Owner setup

1. Create a Resend account; add the domain `mail.mramigroupe.com` (region: EU).
2. Copy the DNS records Resend shows (DKIM TXT, SPF MX + TXT, optional DMARC). They are added to the `mramigroupe.com` zone on Vercel, then Resend verifies the domain.
3. Create an API key with "Sending access" for that domain. Add it in Vercel → cargoflow-ghana → Settings → Environment Variables as `RESEND_API_KEY` (Sensitive, Production + Preview).
4. `EMAIL_FROM = CargoFlow <no-reply@mail.mramigroupe.com>` is added, then the site is redeployed.

## Later

- Use the same domain as Supabase Auth's custom SMTP for sign-up confirmation and password-reset emails (removes the built-in rate limit).
- Email alerts (free-time deadlines, invoices due).
