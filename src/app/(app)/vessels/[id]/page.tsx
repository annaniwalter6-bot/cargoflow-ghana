import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SHIPMENT_STATUS_LABELS, SHIPMENT_STATUS_TONES, type ShipmentStatus } from "@/features/shipments/constants";
import { profileNames, shippingLineOptions } from "@/features/shipments/queries";
import { ScheduleForm } from "@/features/vessels/components/vessel-forms";
import { BERTHING_STATUS_LABELS, BERTHING_STATUS_TONES } from "@/features/vessels/mps-berthing";
import { SOURCE_LABELS, type ScheduleSourceId } from "@/features/vessels/providers";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Vessel schedule" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> };

const dt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const f = (v: string | null) => (v ? dt.format(new Date(v)) : "—");
/** ISO → value for <input type="datetime-local"> in GMT. */
const local = (v: string | null) => (v ? new Date(v).toISOString().slice(0, 16) : "");

const FIELD_LABELS: Record<string, string> = {
  vessel_name: "Vessel", imo_number: "IMO", shipping_line_id: "Shipping line", voyage_number: "Voyage", port: "Port",
  terminal: "Terminal", eta: "ETA", etd: "ETD", ata: "Actual arrival", atd: "Actual departure",
  manifest_reference: "Manifest", source: "Source", source_reference: "Source reference", last_verified_at: "Last verified", notes: "Notes",
  voyage_out: "Voyage out", berth: "Berth", service: "Service", etb: "Expected berthing", atb: "Actual berthing",
  booking_cutoff: "Booking cut-off", gate_closes: "Gate closes", berthing_status: "Status at port",
};
const DATE_FIELDS = ["eta", "etd", "ata", "atd", "etb", "atb", "booking_cutoff", "gate_closes", "last_verified_at"];

function show(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (DATE_FIELDS.includes(field) && typeof value === "string") return f(value);
  if (field === "berthing_status" && typeof value === "string") return BERTHING_STATUS_LABELS[value] ?? value;
  if (field === "source" && typeof value === "string") return SOURCE_LABELS[value as ScheduleSourceId] ?? value;
  if (field === "shipping_line_id") return "changed";
  return String(value);
}

export default async function VesselSchedulePage({ params, searchParams }: Props) {
  const guard = await checkPermission("vessels.view");
  if (!guard.allowed) return <AccessDenied title="Vessel schedule" />;
  const { ctx } = guard;
  const { id } = await params;
  const { saved } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = await createClient();
  const { data: v } = await db.from("vessel_schedules").select("*, shipping_lines(name)").eq("id", id).eq("company_id", ctx.company.id).maybeSingle();
  if (!v) notFound();
  const canManage = hasPermission(ctx.permissions, "vessels.manage");
  const canShipments = hasPermission(ctx.permissions, "shipments.view");

  const [changesRes, shipmentsRes, lines] = await Promise.all([
    db.from("vessel_schedule_changes").select("id, change_type, changed_fields, source, changed_by, changed_at").eq("schedule_id", id).order("changed_at", { ascending: false }).limit(100),
    canShipments ? db.from("shipments").select("id, reference, direction, status, commodity").eq("vessel_schedule_id", id) : Promise.resolve({ data: [] }),
    canManage ? shippingLineOptions(db, ctx.company.id) : Promise.resolve([]),
  ]);
  const changes = changesRes.data ?? [];
  const names = await profileNames(db, changes.map((c) => c.changed_by));

  return (
    <div className="space-y-6">
      {saved && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          Schedule saved.
        </p>
      )}
      <PageHeader
        eyebrow={`Vessel schedule · ${v.port}${v.terminal ? ` · ${v.terminal}` : ""}`}
        title={`${v.vessel_name} · ${v.voyage_number}${v.voyage_out && v.voyage_out !== v.voyage_number ? ` / ${v.voyage_out}` : ""}`}
        description={`${v.shipping_lines?.name ?? "Shipping line not set"}${v.imo_number ? ` · IMO ${v.imo_number}` : ""}`}
        actions={
          <>
            {v.berthing_status && (
              <StatusBadge
                tone={BERTHING_STATUS_TONES[v.berthing_status] ?? "neutral"}
                label={`${BERTHING_STATUS_LABELS[v.berthing_status] ?? v.berthing_status}${v.berth ? ` · ${v.berth}` : ""}`}
                data-testid="berthing-status"
              />
            )}
            <StatusBadge tone="neutral" label={`Source: ${SOURCE_LABELS[v.source as ScheduleSourceId] ?? v.source}`} dot={false} />
          </>
        }
      />

      {(v.berthing_status || v.booking_cutoff || v.gate_closes) && (
        <Card className="shadow-surface" data-testid="mps-berthing">
          <CardHeader>
            <CardTitle className="text-sm">Berthing and cut-offs (MPS Tema)</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
              {[
                ["Expected berthing", v.etb],
                ["Actual berthing", v.atb],
                ["Booking cut-off", v.booking_cutoff],
                ["Gate closes", v.gate_closes],
              ].map(([k, val]) => (
                <div key={k as string}>
                  <dt className="text-xs font-medium text-muted-foreground">{k}</dt>
                  <dd className="tabular">{f(val as string | null)}</dd>
                </div>
              ))}
              <div>
                <dt className="text-xs font-medium text-muted-foreground">Berth</dt>
                <dd>{v.berth ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted-foreground">Service</dt>
                <dd>{v.service ?? "—"}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      )}

      <Card className="shadow-surface">
        <CardContent className="pt-6">
          <dl className="grid gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {[["ETA", v.eta], ["ETD", v.etd], ["Actual arrival", v.ata], ["Actual departure", v.atd], ["Last verified", v.last_verified_at]].map(([k, val]) => (
              <div key={k as string}>
                <dt className="text-xs font-medium text-muted-foreground">{k}</dt>
                <dd className="tabular">{f(val as string | null)}</dd>
              </div>
            ))}
            <div>
              <dt className="text-xs font-medium text-muted-foreground">Manifest</dt>
              <dd>{v.manifest_reference ?? "—"}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {canShipments && (
        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Linked shipments</CardTitle>
          </CardHeader>
          <CardContent>
            {(shipmentsRes.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No shipments are linked to this schedule. Link one from the shipment&apos;s edit page.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm">
                {(shipmentsRes.data ?? []).map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <Link href={`/shipments/${s.id}`} className="tabular font-medium text-primary hover:underline">
                      {s.reference}
                    </Link>
                    <span className="text-muted-foreground">{s.commodity}</span>
                    <StatusBadge tone={SHIPMENT_STATUS_TONES[s.status as ShipmentStatus]} label={SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus]} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {canManage && (
        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Update schedule</CardTitle>
          </CardHeader>
          <CardContent>
            <ScheduleForm
              scheduleId={v.id}
              shippingLines={lines}
              defaults={{
                vesselName: v.vessel_name,
                imoNumber: v.imo_number ?? "",
                shippingLineId: v.shipping_line_id ?? "",
                voyageNumber: v.voyage_number,
                port: v.port,
                terminal: v.terminal ?? "",
                eta: local(v.eta),
                etd: local(v.etd),
                ata: local(v.ata),
                atd: local(v.atd),
                manifestReference: v.manifest_reference ?? "",
                notes: v.notes ?? "",
              }}
            />
          </CardContent>
        </Card>
      )}

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="text-sm">Change history</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-3 text-sm" aria-label="Change history">
            {changes.map((c) => {
              const fields = (c.changed_fields ?? {}) as Record<string, { old: unknown; new: unknown }>;
              return (
                <li key={c.id} className="border-l-2 border-primary/20 pl-3">
                  <p>
                    <span className="font-medium">{c.change_type === "created" ? "Created" : "Updated"}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {f(c.changed_at)} · {c.changed_by ? (names.get(c.changed_by) ?? "Former user") : "System"} · {SOURCE_LABELS[c.source as ScheduleSourceId] ?? c.source}
                    </span>
                  </p>
                  {c.change_type === "updated" && (
                    <ul className="text-xs text-muted-foreground">
                      {Object.entries(fields).map(([k, d]) => (
                        <li key={k}>
                          {FIELD_LABELS[k] ?? k}: {show(k, d.old)} → {show(k, d.new)}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
