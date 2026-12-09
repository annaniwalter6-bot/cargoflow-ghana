import type { Metadata } from "next";
import Link from "next/link";
import { Inbox } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES, describeCargo, type RequestStatus } from "@/features/bookings/constants";
import { INBOX_VIEWS, INBOX_VIEW_LABELS, inboxCounts, listRequests, parseInboxView, type InboxView } from "@/features/bookings/queries";
import { DIRECTION_LABELS, type Direction } from "@/features/shipments/constants";
import { profileNames } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Booking requests" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = Awaited<ReturnType<typeof listRequests>>["rows"][number];

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "—");

const EMPTY: Record<InboxView, { title: string; description: string }> = {
  new: { title: "No new booking requests", description: "When a client requests a booking in the portal it appears here." },
  in_review: { title: "Nothing in review", description: "Requests you or a colleague pick up appear here until they are accepted or declined." },
  done: { title: "No finished requests yet", description: "Accepted, declined and cancelled requests appear here." },
};

export default async function BookingsInboxPage({ searchParams }: Props) {
  const guard = await checkPermission("shipments.view");
  if (!guard.allowed) return <AccessDenied title="Booking requests" />;
  const { ctx } = guard;
  const view = parseInboxView((await searchParams).view);

  const db = await createClient();
  const [{ rows, error }, counts] = await Promise.all([listRequests(db, ctx.company.id, view), inboxCounts(db, ctx.company.id)]);
  const names = await profileNames(db, rows.map((r) => r.handled_by));

  const columns: DataTableColumn<Row>[] = [
    {
      key: "request",
      header: "Request",
      cell: (r) => (
        <Link href={`/bookings/${r.id}`} className="tabular font-medium whitespace-nowrap text-primary hover:underline">
          {r.request_number}
        </Link>
      ),
    },
    {
      key: "client",
      header: "Client",
      cell: (r) => (
        <div className="min-w-40">
          <p className="font-medium">{r.clients?.name ?? "—"}</p>
          <p className="text-xs text-muted-foreground">{r.commodity}</p>
        </div>
      ),
    },
    {
      key: "cargo",
      header: "Cargo",
      cell: (r) => (
        <div className="whitespace-nowrap">
          <p>{DIRECTION_LABELS[r.direction as Direction]}</p>
          <p className="text-xs text-muted-foreground">{describeCargo(r)}</p>
        </div>
      ),
    },
    {
      key: "route",
      header: "Route",
      cell: (r) => (
        <span className="whitespace-nowrap">
          {r.port_of_loading} → {r.port_of_discharge}
        </span>
      ),
    },
    { key: "date", header: "Wanted by", cell: (r) => <span className="tabular whitespace-nowrap">{fmtDate(r.preferred_date)}</span> },
    {
      key: "received",
      header: view === "done" ? "Decided" : "Received",
      cell: (r) => <span className="tabular whitespace-nowrap text-muted-foreground">{dtFmt.format(new Date(view === "done" ? (r.decided_at ?? r.submitted_at) : r.submitted_at))}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <div className="space-y-0.5">
          <StatusBadge tone={REQUEST_STATUS_TONES[r.status as RequestStatus]} label={REQUEST_STATUS_LABELS[r.status as RequestStatus]} />
          {r.handled_by && <p className="text-xs text-muted-foreground">{names.get(r.handled_by) ?? "Former user"}</p>}
          {r.shipments?.reference && (
            <Link href={`/shipments/${r.shipment_id}`} className="tabular text-xs text-primary hover:underline">
              {r.shipments.reference}
            </Link>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operations"
        title="Booking requests"
        description="Bookings your clients requested in the portal. Pick one up, book the space with the shipping line, then accept it to open the case."
      />

      <nav aria-label="Request views" className="flex gap-1 border-b">
        {INBOX_VIEWS.map((v) => (
          <Link
            key={v}
            href={v === "new" ? "/bookings" : `/bookings?view=${v}`}
            aria-current={v === view ? "page" : undefined}
            className={cn(
              "inline-flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors",
              v === view ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {INBOX_VIEW_LABELS[v]}
            <span className={cn("tabular rounded-full px-1.5 text-xs", v === "new" && counts.new > 0 ? "bg-warning text-white" : "bg-muted")}>
              {counts[v]}
            </span>
          </Link>
        ))}
      </nav>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Booking requests could not be loaded. Please try again.
        </p>
      ) : (
        <DataTable
          caption="Booking requests"
          columns={columns}
          rows={rows}
          getRowKey={(r) => r.id}
          empty={<EmptyState icon={Inbox} {...EMPTY[view]} />}
        />
      )}
    </div>
  );
}
