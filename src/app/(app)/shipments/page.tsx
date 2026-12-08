import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Ship } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  ACTIVE_STATUSES,
  DIRECTION_LABELS,
  PRIORITY_LABELS,
  PRIORITY_TONES,
  SHIPMENT_STATUS_LABELS,
  SHIPMENT_STATUS_TONES,
  type Direction,
  type Priority,
  type ShipmentStatus,
} from "@/features/shipments/constants";
import { clientOptions } from "@/features/shipments/queries";
import {
  SHIPMENTS_PAGE_SIZE,
  parseShipmentListParams,
  shipmentListHref,
  type ShipmentSortKey,
} from "@/features/shipments/schemas";
import { ShipmentFilters } from "@/features/shipments/components/shipment-filters";
import { checkPermission } from "@/lib/auth/guards";
import { hasAnyPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Shipments" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = {
  id: string;
  reference: string;
  direction: string;
  status: string;
  priority: string;
  commodity: string;
  vessel_name: string | null;
  voyage_number: string | null;
  eta: string | null;
  shipment_date: string | null;
  clients: { name: string } | null;
};

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d}T00:00:00Z`)) : "—");

const COLUMNS: DataTableColumn<Row>[] = [
  {
    key: "reference",
    header: "Reference",
    sortable: true,
    cell: (s) => (
      <Link href={`/shipments/${s.id}`} className="tabular font-medium text-primary hover:underline">
        {s.reference}
      </Link>
    ),
  },
  { key: "client", header: "Client", cell: (s) => s.clients?.name ?? "—" },
  { key: "direction", header: "Direction", cell: (s) => DIRECTION_LABELS[s.direction as Direction] ?? s.direction },
  {
    key: "commodity",
    header: "Commodity",
    headerClassName: "hidden lg:table-cell",
    className: "hidden max-w-56 truncate lg:table-cell",
    cell: (s) => s.commodity,
  },
  {
    key: "vessel",
    header: "Vessel / voyage",
    headerClassName: "hidden md:table-cell",
    className: "hidden md:table-cell",
    cell: (s) => (s.vessel_name ? `${s.vessel_name}${s.voyage_number ? ` · ${s.voyage_number}` : ""}` : "—"),
  },
  { key: "eta", header: "ETA", sortable: true, className: "tabular whitespace-nowrap", cell: (s) => fmtDate(s.eta) },
  {
    key: "priority",
    header: "Priority",
    cell: (s) => <StatusBadge tone={PRIORITY_TONES[s.priority as Priority]} label={PRIORITY_LABELS[s.priority as Priority] ?? s.priority} dot={false} />,
  },
  {
    key: "status",
    header: "Status",
    cell: (s) => <StatusBadge tone={SHIPMENT_STATUS_TONES[s.status as ShipmentStatus]} label={SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus] ?? s.status} />,
  },
];

export default async function ShipmentsPage({ searchParams }: Props) {
  const guard = await checkPermission("shipments.view");
  if (!guard.allowed) return <AccessDenied title="Shipments" />;
  const { ctx } = guard;
  const p = parseShipmentListParams(await searchParams);
  const canBook = hasAnyPermission(ctx.permissions, ["shipments.manage_import", "shipments.manage_export"]);

  const db = await createClient();
  const from = (p.page - 1) * SHIPMENTS_PAGE_SIZE;
  let query = db
    .from("shipments")
    .select("id, reference, direction, status, priority, commodity, vessel_name, voyage_number, eta, shipment_date, clients(name)", { count: "exact" })
    .eq("company_id", ctx.company.id);
  if (p.q) {
    // `q` is sanitised (no PostgREST/LIKE metacharacters) by parseShipmentListParams.
    const like = `%${p.q}%`;
    query = query.or(
      `reference.ilike.${like},commodity.ilike.${like},booking_reference.ilike.${like},bill_of_lading_no.ilike.${like},vessel_name.ilike.${like}`,
    );
  }
  if (p.direction) query = query.eq("direction", p.direction);
  if (p.status === "active") query = query.in("status", [...ACTIVE_STATUSES]);
  else if (p.status) query = query.eq("status", p.status);
  if (p.priority) query = query.eq("priority", p.priority);
  if (p.clientId) query = query.eq("client_id", p.clientId);

  const [{ data, count, error }, clients] = await Promise.all([
    query
      .order(p.sort, { ascending: p.dir === "asc", nullsFirst: false })
      .order("id")
      .range(from, from + SHIPMENTS_PAGE_SIZE - 1),
    clientOptions(db, ctx.company.id, p.clientId),
  ]);
  const rows = (data ?? []) as Row[];
  const total = count ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / SHIPMENTS_PAGE_SIZE));
  const filtered = Boolean(p.q || p.direction || p.status || p.priority || p.clientId);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Shipments"
        description="Import and export shipment files. A new booking starts in status Booked."
        actions={
          canBook ? (
            <Button asChild className="h-9">
              <Link href="/shipments/new">
                <Plus className="size-4" aria-hidden="true" />
                New booking
              </Link>
            </Button>
          ) : undefined
        }
      />

      <ShipmentFilters key={JSON.stringify(p)} params={p} clients={clients} />

      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Shipments could not be loaded. Please try again.
        </p>
      ) : (
        <>
          <DataTable
            caption="Shipments"
            columns={COLUMNS}
            rows={rows}
            getRowKey={(s) => s.id}
            sort={{ key: p.sort, direction: p.dir }}
            sortHref={(key, dir) => shipmentListHref({ ...p, sort: key as ShipmentSortKey, dir, page: 1 })}
            empty={
              <EmptyState
                icon={Ship}
                title={filtered ? "No shipments match these filters" : "No shipments yet"}
                description={filtered ? "Try different filters." : canBook ? "Create the first booking to start tracking a shipment." : "Bookings created by your colleagues will appear here."}
              />
            }
          />
          {total > 0 && (
            <nav aria-label="Pagination" className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
              <p className="tabular">
                {from + 1}–{Math.min(from + rows.length, total)} of {total}
              </p>
              <div className="flex gap-2">
                {p.page > 1 && (
                  <Button asChild variant="outline" className="h-8">
                    <Link href={shipmentListHref({ ...p, page: p.page - 1 })}>Previous</Link>
                  </Button>
                )}
                {p.page < lastPage && (
                  <Button asChild variant="outline" className="h-8">
                    <Link href={shipmentListHref({ ...p, page: p.page + 1 })}>Next</Link>
                  </Button>
                )}
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
