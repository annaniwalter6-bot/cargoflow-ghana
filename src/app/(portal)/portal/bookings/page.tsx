import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  PORTAL_REQUEST_STATUS_LABELS,
  REQUEST_STATUS_TONES,
  describeCargo,
  isOpenRequest,
  type RequestStatus,
} from "@/features/bookings/constants";
import { cancelBookingRequestAction } from "@/features/bookings/portal-actions";
import { DIRECTION_LABELS, type Direction } from "@/features/shipments/constants";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Bookings" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const fmt = (d: string) => dFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));

const NEXT_STEP: Record<RequestStatus, string> = {
  submitted: "We have received your request and will contact you shortly.",
  in_review: "Our team is booking space with the shipping line.",
  accepted: "Your booking is confirmed. Follow its progress under Overview.",
  declined: "We could not take this booking.",
  cancelled: "You cancelled this request.",
};

export default async function PortalBookingsPage({ searchParams }: Props) {
  await requireClient();
  const flags = await searchParams;
  const db = await createClient();
  // Client-safe function: only this portal user's client records, no staff data.
  const { data, error } = await db.rpc("portal_list_booking_requests");
  const requests = data ?? [];
  const multipleAccounts = new Set(requests.map((r) => r.client_id)).size > 1;

  return (
    <div className="space-y-6">
      {flags.sent && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          Booking request {flags.sent} sent. We will confirm once the space is booked.
        </p>
      )}
      {flags.cancelled && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          Request cancelled.
        </p>
      )}
      {flags.error && (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          That request can no longer be cancelled. It may already be confirmed — please contact us.
        </p>
      )}

      <PageHeader
        eyebrow="Client portal"
        title="Bookings"
        description="Request a new booking and follow what happens to it."
        actions={
          <Button asChild className="h-9">
            <Link href="/portal/bookings/new">
              <Plus className="size-4" aria-hidden="true" />
              Request a booking
            </Link>
          </Button>
        }
      />

      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Your booking requests could not be loaded. Please try again later.
        </p>
      ) : requests.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No booking requests yet"
          description="Tell us what you want to ship and we will book it for you."
          action={
            <Button asChild>
              <Link href="/portal/bookings/new">Request a booking</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3" aria-label="Your booking requests">
          {requests.map((r) => {
            const status = r.status as RequestStatus;
            return (
              <li key={r.id} className="rounded-lg border bg-card p-4 shadow-surface" data-testid="portal-booking-request">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular font-semibold">{r.request_number}</span>
                  <StatusBadge tone={REQUEST_STATUS_TONES[status]} label={PORTAL_REQUEST_STATUS_LABELS[status]} />
                  <span className="text-sm text-muted-foreground">
                    {DIRECTION_LABELS[r.direction as Direction]} · {r.commodity}
                    {multipleAccounts ? ` · ${r.client_name}` : ""}
                  </span>
                  {isOpenRequest(status) && (
                    <form action={cancelBookingRequestAction} className="ml-auto">
                      <input type="hidden" name="requestId" value={r.id} />
                      <Button type="submit" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground">
                        Cancel request
                      </Button>
                    </form>
                  )}
                </div>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">Containers / space</dt>
                    <dd>{describeCargo(r)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Route</dt>
                    <dd>{[r.port_of_loading, r.port_of_discharge, r.final_destination].filter(Boolean).join(" → ")}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Wanted by</dt>
                    <dd className="tabular">{r.preferred_date ? fmt(r.preferred_date) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Sent</dt>
                    <dd className="tabular">{dtFmt.format(new Date(r.submitted_at))}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-sm" data-testid="portal-booking-next">
                  {NEXT_STEP[status]}
                  {status === "accepted" && r.shipment_reference && (
                    <>
                      {" "}
                      Shipment reference: <span className="tabular font-semibold">{r.shipment_reference}</span>.
                    </>
                  )}
                  {status === "declined" && r.decline_reason && <> Reason: {r.decline_reason}</>}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
