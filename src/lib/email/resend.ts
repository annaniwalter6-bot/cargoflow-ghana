import "server-only";

/**
 * Transactional email through Resend's HTTP API (no SDK needed).
 *
 * Configured with two server-only environment variables:
 * - RESEND_API_KEY: the sending key (set by the owner in Vercel as Sensitive;
 *   never logged or shown);
 * - EMAIL_FROM: the sender, e.g. "CargoFlow <no-reply@mail.mramigroupe.com>",
 *   on a domain verified in Resend.
 * Without both, email is "not configured" and callers fall back to showing the
 * link on screen.
 */

const RESEND_URL = "https://api.resend.com/emails";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Resend de-duplicates sends with the same key for 24 hours. */
  idempotencyKey?: string;
}

export type SendResult = { ok: true; id: string } | { ok: false; reason: "not_configured" | "rejected" | "unreachable" };

export function emailConfig(source: Record<string, string | undefined> = process.env): { apiKey: string; from: string } | null {
  const apiKey = source.RESEND_API_KEY?.trim();
  const from = source.EMAIL_FROM?.trim();
  if (!apiKey || !from || !apiKey.startsWith("re_") || !/<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>$|^[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+$/.test(from)) return null;
  return { apiKey, from };
}

export function isEmailConfigured(): boolean {
  return emailConfig() !== null;
}

export async function sendEmail(message: EmailMessage, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  const config = emailConfig();
  if (!config) return { ok: false, reason: "not_configured" };
  try {
    const res = await fetchImpl(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Status only: the response body may echo the recipient.
      console.error("Email send rejected by Resend:", res.status);
      return { ok: false, reason: "rejected" };
    }
    const body = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: body.id ?? "" };
  } catch {
    console.error("Email send failed: Resend unreachable");
    return { ok: false, reason: "unreachable" };
  }
}
