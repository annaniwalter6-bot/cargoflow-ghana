import type { Metadata } from "next";
import Link from "next/link";
import { Building2, FileText, Plus, Ship } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DIRECTION_LABELS, SHIPMENT_STATUS_LABELS, SHIPMENT_STATUS_TONES, type Direction, type ShipmentStatus } from "@/features/shipments/constants";
import { todayGh } from "@/features/dashboard/metrics";
import { portalPaymentStatus } from "@/features/portal/invoice-filters";
import { listPortalInvoices } from "@/features/portal/invoices";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string) => dFmt.format(new Date(`${d}T00:00:00Z`));

const CLIENT_TYPE_LABELS: Record<string, string> = {
  importer: "Importer",
  exporter: "Exporter",
  both: "Importer & exporter",
};

export default async function PortalHomePage() {
  const ctx = await requireClient();
  const supabase = await createClient();

  // RLS limits this to the client records linked to the signed-in portal user
  // (`app.portal_client_ids()`); the explicit filter is defence in depth.
  // Client-safe shipment summary (no internal notes or staff data).
  const { data: shipmentRows } = await supabase.rpc("portal_list_shipments");
  const shipments = shipmentRows ?? [];
  // Issued invoices only (client-safe function); counts by the client-facing payment status.
  const { rows: invoices } = await listPortalInvoices(supabase);
  const today = todayGh();
  const open = invoices.filter((i) => i.status === "issued" || i.status === "partially_paid");
  const overdue = open.filter((i) => portalPaymentStatus(i, today).label === "Overdue");

  const { data: clients, error } = await supabase
    .from("clients")
    .select("id, client_code, name, client_type, status")
    .in("id", ctx.clientIds)
    .order("name", { ascending: true });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Client portal"
        title={`Welcome${ctx.profile.fullName ? `, ${ctx.profile.fullName}` : ""}`}
        description={`Your account with ${ctx.company.name}.`}
        actions={
          <Button asChild className="h-9">
            <Link href="/portal/bookings/new">
              <Plus className="size-4" aria-hidden="true" />
              Request a booking
            </Link>
          </Button>
        }
      />

      <section aria-labelledby="accounts-heading" className="space-y-3">
        <h2 id="accounts-heading" className="text-sm font-semibold">
          Your client account{(clients?.length ?? 0) === 1 ? "" : "s"}
        </h2>
        {error ? (
          <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
            Your account details could not be loaded. Please try again later.
          </p>
        ) : clients && clients.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {clients.map((client) => (
              <Card key={client.id} className="shadow-surface" data-testid="portal-client">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Building2 className="size-4 text-primary" aria-hidden="true" />
                      <CardTitle className="text-[0.9375rem]">{client.name}</CardTitle>
                    </div>
                    <StatusBadge
                      tone={client.status === "active" ? "success" : "neutral"}
                      label={client.status === "active" ? "Active" : "Inactive"}
                    />
                  </div>
                  <CardDescription>
                    {CLIENT_TYPE_LABELS[client.client_type] ?? client.client_type}
                    {client.client_code ? (
                      <>
                        {" · "}
                        <span className="tabular">{client.client_code}</span>
                      </>
                    ) : null}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Building2}
            title="No client account is linked yet"
            description="Contact your freight forwarder if you expected to see your company here."
          />
        )}
      </section>

      <section aria-labelledby="shipments-heading" className="space-y-3">
        <div className="flex items-center gap-2.5">
          <Ship className="size-4 text-primary" aria-hidden="true" />
          <h2 id="shipments-heading" className="text-sm font-semibold">
            Your shipments
          </h2>
        </div>
        {shipments.length === 0 ? (
          <EmptyState icon={Ship} title="No shipments yet" description="Once a booking is confirmed, its shipment and progress appear here." />
        ) : (
          <ul className="grid gap-3" aria-label="Your shipments">
            {shipments.map((s) => (
              <li key={s.id} className="rounded-lg border bg-card p-4 shadow-surface" data-testid="portal-shipment">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/portal/shipments/${s.id}`} className="tabular font-semibold text-primary hover:underline">
                    {s.reference}
                  </Link>
                  <StatusBadge tone={SHIPMENT_STATUS_TONES[s.status as ShipmentStatus]} label={SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus] ?? s.status} />
                  <span className="text-sm text-muted-foreground">
                    {DIRECTION_LABELS[s.direction as Direction]} · {s.commodity}
                  </span>
                </div>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">Vessel / voyage</dt>
                    <dd>{s.vessel_name ? `${s.vessel_name}${s.voyage_number ? ` · ${s.voyage_number}` : ""}` : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Route</dt>
                    <dd>{[s.port_of_loading, s.port_of_discharge, s.final_destination].filter(Boolean).join(" → ") || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">ETA / arrived</dt>
                    <dd className="tabular">{s.ata ? `Arrived ${fmt(s.ata)}` : s.eta ? fmt(s.eta) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Progress</dt>
                    <dd>
                      {s.milestones_completed} of {s.milestones_total} milestones · {s.container_count} container{s.container_count === 1 ? "" : "s"}
                    </dd>
                  </div>
                </dl>
                <Link href={`/portal/shipments/${s.id}`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
                  Containers and documents
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="invoices-heading" className="space-y-3">
        <div className="flex items-center gap-2.5">
          <FileText className="size-4 text-primary" aria-hidden="true" />
          <h2 id="invoices-heading" className="text-sm font-semibold">
            Your invoices
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border bg-card p-4 text-sm shadow-surface" data-testid="portal-invoice-summary">
          <span>
            <span className="tabular font-semibold">{open.length}</span> awaiting payment
          </span>
          {overdue.length > 0 && (
            <span className="text-danger">
              <span className="tabular font-semibold">{overdue.length}</span> overdue
            </span>
          )}
          <span className="text-muted-foreground">
            <span className="tabular">{invoices.length}</span> issued in total
          </span>
          <Link href="/portal/invoices" className="ml-auto font-medium text-primary hover:underline">
            View invoices
          </Link>
        </div>
      </section>
    </div>
  );
}
