import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronRight, PackageCheck, Truck } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DepotEntryForm, WeighingForm } from "@/features/depot/components/depot-forms";
import { DEPOT_OPEN_STATUSES } from "@/features/depot/constants";
import { depotHref, parseDepotParams } from "@/features/depot/list-params";
import {
  CONTAINER_EVENT_LABELS,
  DIRECTION_LABELS,
  SHIPMENT_STATUS_LABELS,
  SHIPMENT_STATUS_TONES,
  label,
  type Direction,
  type ShipmentStatus,
} from "@/features/shipments/constants";
import { VGM_ENABLED, VGM_STATUS_LABELS, VGM_STATUS_TONES, type VgmStatus } from "@/features/paperwork/constants";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Depot Entry" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : null);

export default async function DepotPage({ searchParams }: Props) {
  const guard = await checkPermission("containers.record");
  if (!guard.allowed) return <AccessDenied title="Depot Entry" />;
  const { ctx } = guard;
  const params = parseDepotParams(await searchParams);
  const db = await createClient();

  if (params.caseId) {
    const { data: s } = await db
      .from("shipments")
      .select("id, reference, direction, load_type, status, commodity, booking_reference, etd, eta, vessel_name, clients(name), shipping_lines(name)")
      .eq("id", params.caseId)
      .eq("company_id", ctx.company.id)
      .maybeSingle();
    if (!s) {
      return (
        <div className="space-y-4">
          <PageHeader title="Depot Entry" />
          <EmptyState icon={Truck} title="Case not found" description="It may have been removed, or it belongs to another company." />
        </div>
      );
    }
    const direction = s.direction as Direction;
    const open = (DEPOT_OPEN_STATUSES as readonly string[]).includes(s.status);
    const [trackingRes, eventsRes, vgmRes] = await Promise.all([
      db.from("shipment_container_tracking").select("shipment_container_id, container_number, size_type, seal_number, last_event").eq("shipment_id", s.id).order("container_number"),
      db.from("container_events").select("container_id, event_type, location, occurred_at").eq("shipment_id", s.id).is("voided_at", null).order("occurred_at"),
      db.from("container_vgm").select("id, shipment_container_id, gross_mass_kg, method, weighbridge_ticket, weighed_on, status").eq("shipment_id", s.id),
    ]);
    const tracking = trackingRes.data ?? [];
    const vgms = new Map((vgmRes.data ?? []).map((v) => [v.shipment_container_id, v]));
    const lastSize = tracking.at(-1)?.size_type ?? undefined;
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link href={depotHref({ direction: direction, q: params.q })} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All cases
        </Link>
        <PageHeader
          eyebrow={`Depot entry · ${DIRECTION_LABELS[direction]}`}
          title={s.reference}
          description={[s.clients?.name, s.commodity, s.booking_reference ? `Booking ${s.booking_reference}` : null, s.shipping_lines?.name].filter(Boolean).join(" · ")}
          actions={<StatusBadge tone={SHIPMENT_STATUS_TONES[s.status as ShipmentStatus]} label={SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus]} />}
        />
        {open ? (
          <Card className="shadow-surface">
            <CardHeader>
              <CardTitle className="text-sm">Record a container</CardTitle>
              <CardDescription>Each container you record appears on the case straight away for the documentation team.</CardDescription>
            </CardHeader>
            <CardContent>
              <DepotEntryForm shipmentId={s.id} direction={direction} defaultSize={lastSize} />
            </CardContent>
          </Card>
        ) : (
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">This case is closed; containers can no longer be added.</p>
        )}
        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Containers on this case ({tracking.length})</CardTitle>
            {VGM_ENABLED && direction === "export" && <CardDescription>Add the weighbridge weight for the VGM. The documentation team submits it to the shipping line.</CardDescription>}
          </CardHeader>
          <CardContent>
            {tracking.length === 0 ? (
              <p className="text-sm text-muted-foreground">No containers recorded yet.</p>
            ) : (
              <ul className="space-y-3" aria-label="Recorded containers">
                {tracking.map((c) => {
                  const v = vgms.get(c.shipment_container_id ?? "");
                  const editable = open && (!v || v.status === "draft");
                  return (
                    <li key={c.shipment_container_id} className="space-y-3 rounded-md border p-3" data-testid="depot-container">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular font-mono font-semibold">{c.container_number}</span>
                        <span className="text-xs text-muted-foreground">
                          {c.size_type}
                          {c.seal_number ? ` · seal ${c.seal_number}` : ""}
                          {c.last_event ? ` · ${label(CONTAINER_EVENT_LABELS, c.last_event)}` : ""}
                        </span>
                        {VGM_ENABLED && v && (
                          <StatusBadge
                            tone={VGM_STATUS_TONES[v.status as VgmStatus]}
                            label={`VGM ${VGM_STATUS_LABELS[v.status as VgmStatus].toLowerCase()}${v.gross_mass_kg ? ` · ${Number(v.gross_mass_kg).toLocaleString("en-GH")} kg` : ""}`}
                          />
                        )}
                      </div>
                      {VGM_ENABLED && direction === "export" && editable && c.shipment_container_id && c.container_number && (
                        <WeighingForm
                          shipmentId={s.id}
                          shipmentContainerId={c.shipment_container_id}
                          containerNumber={c.container_number}
                          initial={
                            v
                              ? {
                                  vgmId: v.id,
                                  grossMassKg: v.gross_mass_kg !== null ? String(v.gross_mass_kg) : "",
                                  method: v.method ?? "method_1",
                                  weighbridgeTicket: v.weighbridge_ticket ?? "",
                                  weighedOn: v.weighed_on ?? "",
                                }
                              : undefined
                          }
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {(eventsRes.data ?? []).length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                {(eventsRes.data ?? []).length} movement{(eventsRes.data ?? []).length === 1 ? "" : "s"} recorded. Full history is on the case.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Case list: open cases, newest first.
  let query = db
    .from("shipments")
    .select("id, reference, direction, load_type, status, commodity, booking_reference, etd, eta, clients(name)")
    .eq("company_id", ctx.company.id)
    .in("status", [...DEPOT_OPEN_STATUSES])
    .order("created_at", { ascending: false })
    .limit(50);
  if (params.direction) query = query.eq("direction", params.direction);
  if (params.q) query = query.or(`reference.ilike.%${params.q}%,booking_reference.ilike.%${params.q}%,commodity.ilike.%${params.q}%`);
  const { data: cases } = await query;
  const ids = (cases ?? []).map((c) => c.id);
  const { data: links } = ids.length
    ? await db.from("shipment_containers").select("shipment_id").in("shipment_id", ids)
    : { data: [] as { shipment_id: string }[] };
  const counts = new Map<string, number>();
  for (const l of links ?? []) counts.set(l.shipment_id, (counts.get(l.shipment_id) ?? 0) + 1);

  const tabs: { key: DepotTab; label: string }[] = [
    { key: "export", label: "Exports" },
    { key: "import", label: "Imports" },
    { key: "", label: "All" },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Depot Entry" description={VGM_ENABLED ? "Choose the case, then record container numbers, seals and weights as you get them at the depot." : "Choose the case, then record container numbers and seals as you get them at the depot."} />
      <form action="/depot" className="flex gap-2" role="search">
        {params.direction !== "export" && <input type="hidden" name="direction" value={params.direction || "all"} />}
        <label htmlFor="depot-q" className="sr-only">
          Search cases
        </label>
        <input
          id="depot-q"
          name="q"
          defaultValue={params.q}
          placeholder="Case, booking number or goods"
          className="h-11 flex-1 rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
        />
        <button type="submit" className="h-11 rounded-md border bg-card px-4 text-sm font-medium hover:bg-muted">
          Search
        </button>
      </form>
      <nav aria-label="Direction" className="flex gap-1 border-b">
        {tabs.map((t) => (
          <Link
            key={t.key || "all"}
            href={depotHref({ direction: t.key, q: params.q })}
            aria-current={params.direction === t.key ? "page" : undefined}
            className={cn(
              "inline-flex h-10 items-center border-b-2 px-3 text-sm font-medium",
              params.direction === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {(cases ?? []).length === 0 ? (
        <EmptyState icon={PackageCheck} title="No open cases" description={params.q ? "No open case matches your search." : "Open cases appear here once a booking is accepted."} />
      ) : (
        <ul className="divide-y rounded-md border bg-card" aria-label="Open cases">
          {(cases ?? []).map((c) => (
            <li key={c.id}>
              <Link
                href={depotHref({ direction: params.direction, q: params.q, caseId: c.id })}
                className="flex items-center gap-3 px-3 py-3 hover:bg-muted/50"
                data-testid="depot-case"
              >
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="tabular font-medium">{c.reference}</p>
                  <p className="truncate text-[0.8125rem] text-muted-foreground">
                    {[c.clients?.name, c.commodity, c.booking_reference ? `Booking ${c.booking_reference}` : null].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {DIRECTION_LABELS[c.direction as Direction]}
                    {c.direction === "export" && fmt(c.etd) ? ` · ETD ${fmt(c.etd)}` : ""}
                    {c.direction === "import" && fmt(c.eta) ? ` · ETA ${fmt(c.eta)}` : ""}
                  </p>
                </div>
                <span className="tabular shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {counts.get(c.id) ?? 0} ctr
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type DepotTab = "" | "import" | "export";
