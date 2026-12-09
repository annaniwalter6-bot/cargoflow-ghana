import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { BookingRequestForm } from "@/features/bookings/components/booking-request-form";
import { todayGh } from "@/features/dashboard/metrics";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Request a booking" };
export const dynamic = "force-dynamic";

export default async function PortalNewBookingPage() {
  const ctx = await requireClient();
  const db = await createClient();
  // RLS: portal users only see their own client records.
  const { data: clients } = await db
    .from("clients")
    .select("id, name, client_type, status")
    .in("id", ctx.clientIds)
    .order("name");
  const accounts = (clients ?? [])
    .filter((c) => c.status === "active")
    .map((c) => ({ id: c.id, name: c.name, defaultDirection: c.client_type === "importer" ? ("import" as const) : ("export" as const) }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Client portal"
        title="Request a booking"
        description="Tell us what you want to ship. We book the space with the shipping line and confirm here."
      />
      {accounts.length === 0 ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Your account is not active, so bookings cannot be requested online. Please contact us.
        </p>
      ) : (
        <Card className="shadow-surface">
          <CardContent className="pt-6">
            {/* A fresh id per page load makes double submissions harmless (idempotent in the database). */}
            <BookingRequestForm accounts={accounts} submissionId={crypto.randomUUID()} today={todayGh()} />
          </CardContent>
        </Card>
      )}
      <p className="text-sm">
        <Link href="/portal/bookings" className="text-primary hover:underline">
          Back to bookings
        </Link>
      </p>
    </div>
  );
}
