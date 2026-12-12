import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { getPublicEnv } from "@/lib/env/public";
import { isEmailConfigured, sendEmail } from "@/lib/email/resend";
import type { Database } from "@/types/database";

import { bookingRequestEmail, dailyDigestEmail, depotContainersEmail } from "./emails";

/**
 * Sends email alerts. The database hands out queued alerts and the daily
 * digest only to the holder of the alerts token (CRON_SECRET); without it, or
 * without email set up, nothing is sent and nothing fails.
 */

type Recipient = { email: string; name: string };

function alertsToken(): string | null {
  const t = process.env.CRON_SECRET?.trim();
  return t && t.length >= 32 ? t : null;
}

function anonClient() {
  const env = getPublicEnv();
  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const appUrl = () => getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? null;

export function alertsEnabled(): boolean {
  return isEmailConfigured() && alertsToken() !== null;
}

/** Emails every queued alert once (booking requests, depot containers). */
export async function dispatchQueuedAlerts(): Promise<{ alerts: number; emails: number }> {
  const token = alertsToken();
  if (!token || !isEmailConfigured()) return { alerts: 0, emails: 0 };
  const { data, error } = await anonClient().rpc("claim_alerts", { p_token: token });
  if (error) {
    console.error("claim_alerts failed:", error.code);
    return { alerts: 0, emails: 0 };
  }
  let emails = 0;
  const url = appUrl();
  for (const a of data ?? []) {
    const details = (a.details ?? {}) as Record<string, unknown>;
    const message = a.kind === "booking_request" ? bookingRequestEmail(a.company_name, details, url) : depotContainersEmail(a.company_name, details, url);
    const key = `${a.kind}/${String(details.booking_request_id ?? details.shipment_id ?? "")}/${message.subject}`;
    for (const r of (a.recipients ?? []) as Recipient[]) {
      const sent = await sendEmail({ to: r.email, ...message, idempotencyKey: `${key}/${r.email}`.slice(0, 256) });
      if (sent.ok) emails++;
    }
  }
  return { alerts: (data ?? []).length, emails };
}

/** The morning digest: free time and invoices, one email per person. */
export async function sendDailyDigest(today: string): Promise<{ people: number; emails: number }> {
  const token = alertsToken();
  if (!token || !isEmailConfigured()) return { people: 0, emails: 0 };
  const { data, error } = await anonClient().rpc("daily_alert_digest", { p_token: token });
  if (error) {
    console.error("daily_alert_digest failed:", error.code);
    return { people: 0, emails: 0 };
  }
  let emails = 0;
  const url = appUrl();
  for (const row of data ?? []) {
    const containers = (row.containers ?? []) as Record<string, unknown>[];
    const invoices = (row.invoices ?? []) as Record<string, unknown>[];
    if (containers.length === 0 && invoices.length === 0) continue;
    const message = dailyDigestEmail(row.company_name, row.full_name, containers, invoices, url);
    const sent = await sendEmail({ to: row.email, ...message, idempotencyKey: `digest/${today}/${row.company_id}/${row.email}`.slice(0, 256) });
    if (sent.ok) emails++;
  }
  return { people: (data ?? []).length, emails };
}
