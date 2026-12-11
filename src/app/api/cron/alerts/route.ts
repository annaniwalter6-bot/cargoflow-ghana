import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { dispatchQueuedAlerts, sendDailyDigest } from "@/features/alerts/dispatch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(header: string | null): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Daily alerts run (Vercel Cron, see vercel.json): sends any queued alerts that
 * were not sent at the time, then the morning digest. Vercel sends
 * `Authorization: Bearer <CRON_SECRET>`; anything else is 401.
 */
export async function GET(request: Request) {
  if (!authorised(request.headers.get("authorization"))) return new NextResponse("Unauthorized", { status: 401 });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Accra" });
  const queued = await dispatchQueuedAlerts();
  const digest = await sendDailyDigest(today);
  return NextResponse.json({ queued, digest });
}
