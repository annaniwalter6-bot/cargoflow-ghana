# ADR 0022 — Email alerts

Date: 2026-12-11 · Status: proposed (awaiting owner approval)

## Context

Owner request 2026-12-10: "mail alerts". Email sending through Resend was set up in ADR 0020.

## Decision

- **Immediate alerts**, queued by database triggers into `alert_events` and sent right after the action (`after()`):
  - **New booking request** (client portal) → staff whose role manages that direction (`shipments.manage_import` / `manage_export`). Includes the client, commodity, containers, route and preferred date, with a link to the request.
  - **Containers recorded at the depot** → staff with `documents.manage`, except the person who recorded them. One email per case and recorder, listing number, size and seal, with a link to the case.
- **Daily digest** at 06:30 Ghana time (Vercel Cron → `GET /api/cron/alerts`). One email per person, only when there is something to act on:
  - containers on open cases whose demurrage or detention free time is over or ends within 3 days → shipment managers for that direction;
  - issued invoices overdue or due within 3 days, with a balance → finance roles.
  - The cron run also sends any queued alert that was not sent at the time.
- **Opt-out:** "Email me alerts" on My profile (`profiles.email_alerts`, on by default). It covers both alerts and the digest.
- **Security:**
  - `claim_alerts()` and `daily_alert_digest()` return staff email addresses, so they work only with the alerts token. That token is `CRON_SECRET`, a long random secret held by the server (Vercel, Sensitive). The database stores only its SHA-256 in `app.alert_tokens`, set per environment and never in a migration.
  - The queue table has no client access.
  - `/api/cron/alerts` answers 401 without `Authorization: Bearer <CRON_SECRET>`.
  - Each email goes to one recipient, so addresses aren't shared. Resend idempotency keys prevent duplicates on retries.
- **Fallback:** without email configured or without the token, nothing is sent and nothing fails.
- **Files:**
  - Migration `20261211110000_email_alerts.sql`; pgTAP `160_email_alerts.test.sql`.
  - `src/features/alerts/` (templates, dispatcher, preference); `src/lib/email/html.ts`.
  - `vercel.json` (cron).

## Later

SMS / WhatsApp alerts, per-alert preferences, alerts for clients (e.g. container recorded, invoice issued).
