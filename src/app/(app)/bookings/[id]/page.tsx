import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Hand } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pickUpRequestAction } from "@/features/bookings/actions";
import { RequestDecision } from "@/features/bookings/components/request-decision";
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES, describeCargo, isOpenRequest, type RequestStatus } from "@/features/bookings/constants";
import { getRequest } from "@/features/bookings/queries";
import { DIRECTION_LABELS, LOAD_TYPE_LABELS, managePermissionFor, type Direction, type LoadType } from "@/features/shipments/constants";
import { profileNames, shippingLineOptions, staffOptions, type Option } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Booking request" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : null);
const num = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 3 });

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

export default async function BookingRequestPage({ params, searchParams }: Props) {
  const guard = await checkPermission("shipments.view");
  if (!guard.allowed) return <AccessDenied title="Booking request" />;
  const { ctx } = guard;
  const { id } = await params;
  const flags = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = await createClient();
  const r = await getRequest(db, ctx.company.id, id);
  if (!r) notFound();

  const status = r.status as RequestStatus;
  const direction = r.direction as Direction;
  const open = isOpenRequest(status);
  const canHandle = hasPermission(ctx.permissions, managePermissionFor(direction));
  const [names, lines, staff] = await Promise.all([
    profileNames(db, [r.handled_by, r.decided_by, r.submitted_by]),
    open && canHandle ? shippingLineOptions(db, ctx.company.id) : Promise.resolve([] as Option[]),
    open && canHandle ? staffOptions(db, ctx.company.id) : Promise.resolve([] as Option[]),
  ]);
  const nameOf = (uid: string | null) => (uid ? (names.get(uid) ?? "Former user") : null);

  return (
    <div className="space-y-6">
      {flags.picked && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          You picked up this request. Book the space with the shipping line, then accept it below.
        </p>
      )}
      {flags.declined && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          Request declined. The client can see your reason in the portal.
        </p>
      )}
      {flags.error && (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          That did not work — the request may already have been handled. Please check its status.
        </p>
      )}

      <PageHeader
        eyebrow={`Booking request · ${DIRECTION_LABELS[direction]}`}
        title={r.request_number}
        description={
          <>
            {r.clients ? (
              <Link href={`/clients/${r.clients.id}`} className="font-medium text-primary hover:underline">
                {r.clients.name}
              </Link>
            ) : null}
            {" · "}
            {r.commodity}
          </>
        }
        actions={
          <>
            <StatusBadge tone={REQUEST_STATUS_TONES[status]} label={REQUEST_STATUS_LABELS[status]} data-testid="request-status" />
            {r.shipments && (
              <Button asChild className="h-8">
                <Link href={`/shipments/${r.shipments.id}`}>
                  Open case {r.shipments.reference}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="shadow-surface xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm">What the client asked for</CardTitle>
            <CardDescription>
              Sent {dtFmt.format(new Date(r.submitted_at))}
              {nameOf(r.submitted_by) ? ` by ${nameOf(r.submitted_by)}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Type">{`${DIRECTION_LABELS[direction]} · ${LOAD_TYPE_LABELS[r.load_type as LoadType] ?? r.load_type}`}</Field>
              <Field label="Containers / space">{describeCargo(r)}</Field>
              <Field label="Commodity">{r.commodity}</Field>
              <Field label="Port of loading">{r.port_of_loading}</Field>
              <Field label="Port of discharge">{r.port_of_discharge}</Field>
              <Field label="Final destination">{r.final_destination}</Field>
              <Field label="Wanted by">{fmtDate(r.preferred_date)}</Field>
              <Field label="Gross weight">{r.gross_weight_kg !== null ? `${num.format(Number(r.gross_weight_kg))} kg` : null}</Field>
              <Field label="Volume">{r.volume_cbm !== null ? `${num.format(Number(r.volume_cbm))} m³` : null}</Field>
              <Field label={direction === "export" ? "Pick-up address" : "Delivery address"}>{r.cargo_address}</Field>
            </dl>
            {r.client_notes && (
              <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <p className="text-xs font-medium text-muted-foreground">Client&apos;s note</p>
                <p className="whitespace-pre-wrap">{r.client_notes}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Handling</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3">
              <Field label="Picked up by">
                {nameOf(r.handled_by) ? `${nameOf(r.handled_by)}${r.picked_up_at ? ` · ${dtFmt.format(new Date(r.picked_up_at))}` : ""}` : null}
              </Field>
              <Field label="Decision">
                {r.decided_at ? `${REQUEST_STATUS_LABELS[status]} by ${nameOf(r.decided_by) ?? "—"} · ${dtFmt.format(new Date(r.decided_at))}` : null}
              </Field>
              {r.cancelled_at && <Field label="Cancelled by the client">{dtFmt.format(new Date(r.cancelled_at))}</Field>}
              {r.decline_reason && <Field label="Reason given to the client">{r.decline_reason}</Field>}
            </dl>
          </CardContent>
        </Card>
      </div>

      {open && canHandle && (
        <Card className="shadow-surface">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div className="space-y-1">
              <CardTitle className="text-sm">Next step</CardTitle>
              <CardDescription>
                {status === "submitted"
                  ? "Pick this up so colleagues know you are handling it — or decide straight away."
                  : r.handled_by === ctx.userId
                    ? "You are handling this request."
                    : `${nameOf(r.handled_by) ?? "A colleague"} is handling this request.`}
              </CardDescription>
            </div>
            {(status === "submitted" || r.handled_by !== ctx.userId) && (
              <form action={pickUpRequestAction}>
                <input type="hidden" name="requestId" value={r.id} />
                <Button type="submit" variant="outline" className="h-8">
                  <Hand className="size-3.5" aria-hidden="true" />
                  {status === "submitted" ? "Pick up" : "Take over"}
                </Button>
              </form>
            )}
          </CardHeader>
          <CardContent>
            <RequestDecision requestId={r.id} shippingLines={lines} staff={staff} defaultAssignee={r.handled_by ?? ctx.userId} />
          </CardContent>
        </Card>
      )}
      {open && !canHandle && (
        <p className="text-sm text-muted-foreground">Only staff who manage {direction} shipments can accept or decline this request.</p>
      )}
    </div>
  );
}
