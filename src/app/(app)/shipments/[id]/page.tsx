import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, Container, FileDown, FileText, History, ListChecks, Pencil, Users } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AddMilestoneForm,
  ContainerEventForm,
  DocumentUploadForm,
  LinkContainerForm,
  MilestoneEditor,
  StatusControl,
  UnlinkContainerForm,
  VoidEventForm,
} from "@/features/shipments/components/shipment-forms";
import {
  CONTAINER_EVENT_LABELS,
  CONTAINER_EVENT_ORDER,
  DEADLINE_STATE_LABELS,
  DEADLINE_STATE_TONES,
  DIRECTION_LABELS,
  DOCUMENT_TYPE_LABELS,
  LOAD_TYPE_LABELS,
  MILESTONE_STATUS_LABELS,
  MILESTONE_STATUS_TONES,
  PRIORITY_LABELS,
  PRIORITY_TONES,
  SHIPMENT_STATUS_LABELS,
  SHIPMENT_STATUS_TONES,
  STATUS_TRANSITIONS,
  label,
  managePermissionFor,
  type ContainerEventType,
  type DeadlineState,
  type Direction,
  type MilestoneStatus,
  type Priority,
  type ShipmentStatus,
} from "@/features/shipments/constants";
import { removePartyAction } from "@/features/bookings/actions";
import { CustomsPanel } from "@/features/compliance/components/customs-panel";
import { ShipmentExpenses } from "@/features/expenses/components/shipment-expenses";
import { PaperworkPanel } from "@/features/paperwork/components/paperwork-panel";
import { VGM_ENABLED } from "@/features/paperwork/constants";
import { PartyForm } from "@/features/bookings/components/party-form";
import { PARTY_ROLE_LABELS, type PartyRole } from "@/features/bookings/constants";
import { BERTHING_STATUS_LABELS, BERTHING_STATUS_TONES } from "@/features/vessels/mps-berthing";
import { profileNames, shipmentActivity, shippingLineOptions, staffOptions, type ActivityItem, type Option } from "@/features/shipments/queries";
import { deleteDocumentAction, removeMilestoneAction, setDocumentClientVisibilityAction } from "@/features/shipments/actions";
import { TASK_STATUS_LABELS, isTaskOverdue, type TaskStatus } from "@/features/tasks/constants";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Shipment" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; updated?: string; opened?: string; tab?: string }> };

const TABS = ["overview", "milestones", "containers", "paperwork", "documents", "customs", "expenses", "tasks", "activity"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS: Record<Tab, string> = {
  overview: "Overview",
  milestones: "Milestones",
  containers: "Containers",
  paperwork: VGM_ENABLED ? "VGM & B/L" : "B/L & SI",
  documents: "Documents",
  customs: "Customs & port",
  expenses: "Expenses",
  tasks: "Tasks",
  activity: "Activity",
};

/** Booked → In progress → Completed, with on hold / cancelled shown on the strip. */
function CaseProgress({ status, completed, applicable, next }: { status: ShipmentStatus; completed: number; applicable: number; next: string | null }) {
  const stages: { key: ShipmentStatus; label: string }[] = [
    { key: "booked", label: "Booked" },
    { key: "in_progress", label: "In progress" },
    { key: "completed", label: "Completed" },
  ];
  const reached = status === "completed" ? 2 : status === "in_progress" || status === "on_hold" ? 1 : status === "booked" ? 0 : -1;
  const pct = applicable > 0 ? Math.round((completed / applicable) * 100) : 0;
  return (
    <section aria-label="Case progress" className="rounded-lg border bg-card px-4 py-3 shadow-surface">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <ol className="flex items-center gap-2 text-sm">
          {stages.map((st, i) => {
            const done = i < reached || (i === reached && status === "completed");
            const current = i === reached && status !== "completed";
            return (
              <li key={st.key} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden="true" className={cn("h-px w-6", i <= reached ? "bg-primary" : "bg-border")} />}
                <span
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                    done && "bg-primary text-primary-foreground",
                    current && "bg-accent text-primary ring-1 ring-primary/30",
                    !done && !current && "bg-muted text-muted-foreground",
                  )}
                >
                  {done && <Check className="size-3" aria-hidden="true" />}
                  {st.label}
                </span>
              </li>
            );
          })}
        </ol>
        {status === "on_hold" && <StatusBadge tone="warning" label="On hold" />}
        {status === "cancelled" && <StatusBadge tone="neutral" label="Cancelled" />}
        <div className="flex min-w-48 flex-1 items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Milestones completed" aria-valuemin={0} aria-valuemax={applicable} aria-valuenow={completed}>
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <span className="tabular shrink-0 text-xs text-muted-foreground">
            {completed}/{applicable} milestones
          </span>
        </div>
        {next && (
          <p className="text-xs text-muted-foreground">
            Next: <span className="font-medium text-foreground">{next}</span>
          </p>
        )}
      </div>
    </section>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "—");
const fmtDateTime = (d: string | null) => (d ? dtFmt.format(new Date(d)) : "—");
const num = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 3 });

function Field({ label: l, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{l}</dt>
      <dd className="text-sm">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

function Section({ id, title, description, icon: Icon, children, action }: { id: string; title: string; description?: string; icon: typeof History; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card className="shadow-surface" aria-labelledby={id}>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Icon className="size-4 text-primary" aria-hidden="true" />
            <CardTitle id={id} className="text-sm">
              {title}
            </CardTitle>
          </div>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

export default async function ShipmentDetailPage({ params, searchParams }: Props) {
  const guard = await checkPermission("shipments.view");
  if (!guard.allowed) return <AccessDenied title="Shipment" />;
  const { ctx } = guard;
  const { id } = await params;
  const flags = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = await createClient();
  const { data: s } = await db
    .from("shipments")
    .select("*, clients(id, name, client_code), shipping_lines(name), vessel_schedules(id, vessel_name, voyage_number, port, eta, ata, etb, atb, etd, berth, berthing_status, booking_cutoff, gate_closes, last_verified_at)")
    .eq("id", id)
    .eq("company_id", ctx.company.id)
    .maybeSingle();
  if (!s) notFound();

  const direction = s.direction as Direction;
  const status = s.status as ShipmentStatus;
  const locked = status === "completed" || status === "cancelled";
  const canManage = hasPermission(ctx.permissions, managePermissionFor(direction));
  const canDocs = hasPermission(ctx.permissions, "documents.view");
  const canUpload = hasPermission(ctx.permissions, "documents.manage") && !locked;
  const canTasks = hasPermission(ctx.permissions, "tasks.view");
  const canCustoms = hasPermission(ctx.permissions, "compliance.view");
  const canFinance = hasPermission(ctx.permissions, "finance.view");
  const canReport = hasPermission(ctx.permissions, "reports.operational.view") || hasPermission(ctx.permissions, "reports.financial.view");
  const tabs = TABS.filter(
    (t) => (t !== "documents" || canDocs) && (t !== "tasks" || canTasks) && (t !== "customs" || canCustoms) && (t !== "expenses" || canFinance),
  );
  const tab: Tab = (tabs as readonly string[]).includes(flags.tab ?? "") ? (flags.tab as Tab) : "overview";

  const [milestonesRes, trackingRes, eventsRes, docsRes, tasksRes, partiesRes, requestRes, activity, staff, lines] = await Promise.all([
    db.from("shipment_milestones").select("*").eq("shipment_id", id).order("sort_order").order("created_at"),
    db.from("shipment_container_tracking").select("*").eq("shipment_id", id).order("container_number"),
    db.from("container_events").select("id, container_id, event_type, occurred_at, location, voided_at, void_reason").eq("shipment_id", id).order("occurred_at"),
    canDocs ? db.from("shipment_documents").select("id, title, document_type, file_name, size_bytes, milestone_id, created_at, uploaded_by, client_visible").eq("shipment_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    canTasks ? db.from("tasks").select("id, title, status, priority, due_at, assigned_to").eq("shipment_id", id).order("due_at", { nullsFirst: false }) : Promise.resolve({ data: [] }),
    db.from("shipment_parties").select("id, role, name, contact_person, phone, email, notes").eq("shipment_id", id).order("created_at"),
    db.from("booking_requests").select("id, request_number, submitted_at, client_notes").eq("shipment_id", id).maybeSingle(),
    tab === "activity" ? shipmentActivity(db, id) : Promise.resolve([] as ActivityItem[]),
    canManage && !locked && tab === "milestones" ? staffOptions(db, ctx.company.id) : Promise.resolve([] as Option[]),
    canManage && !locked && tab === "containers" ? shippingLineOptions(db, ctx.company.id) : Promise.resolve([] as Option[]),
  ]);

  const milestones = milestonesRes.data ?? [];
  const tracking = trackingRes.data ?? [];
  const events = eventsRes.data ?? [];
  const docs = docsRes.data ?? [];
  const tasks = tasksRes.data ?? [];
  const parties = partiesRes.data ?? [];
  const request = requestRes.data;
  const names = await profileNames(db, [
    s.assigned_to,
    ...milestones.flatMap((m) => [m.responsible_id, m.completed_by]),
    ...activity.map((a) => a.actorId),
    ...tasks.map((t) => t.assigned_to),
  ]);
  const nameOf = (uid: string | null) => (uid ? (names.get(uid) ?? "Former user") : null);
  const completedCount = milestones.filter((m) => m.status === "completed").length;
  const applicable = milestones.filter((m) => m.status !== "not_applicable").length;
  const nextMilestone = milestones.find((m) => m.status !== "completed" && m.status !== "not_applicable")?.name ?? null;
  const milestoneOptions = milestones.map((m) => ({ value: m.id, label: m.name }));
  const tabCount: Partial<Record<Tab, string>> = {
    milestones: `${completedCount}/${applicable}`,
    containers: String(tracking.length),
    documents: String(docs.length),
    tasks: String(tasks.length),
  };
  const tabHref = (t: Tab) => (t === "overview" ? `/shipments/${id}` : `/shipments/${id}?tab=${t}`);

  return (
    <div className="space-y-5">
      {(flags.created || flags.updated || flags.opened) && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          {flags.opened
            ? "Case opened. The client now sees this booking as confirmed."
            : flags.created
              ? "Booking created."
              : "Shipment updated."}
        </p>
      )}
      <PageHeader
        eyebrow={`Case · ${DIRECTION_LABELS[direction]} · ${LOAD_TYPE_LABELS[s.load_type as "fcl" | "lcl"] ?? s.load_type}`}
        title={s.reference}
        description={
          <>
            {s.clients ? (
              <Link href={`/clients/${s.clients.id}`} className="font-medium text-primary hover:underline">
                {s.clients.name}
              </Link>
            ) : null}
            {" · "}
            {s.commodity}
            {nameOf(s.assigned_to) ? ` · Owner: ${nameOf(s.assigned_to)}` : ""}
          </>
        }
        actions={
          <>
            <StatusBadge tone={PRIORITY_TONES[s.priority as Priority]} label={`${PRIORITY_LABELS[s.priority as Priority]} priority`} dot={false} />
            <StatusBadge tone={SHIPMENT_STATUS_TONES[status]} label={SHIPMENT_STATUS_LABELS[status]} data-testid="shipment-status" />
            {canReport && (
              <Button asChild variant="outline" className="h-8">
                <a href={`/api/shipments/${id}/report`}>
                  <FileDown className="size-3.5" aria-hidden="true" />
                  Report (PDF)
                </a>
              </Button>
            )}
            {canManage && !locked && (
              <Button asChild variant="outline" className="h-8">
                <Link href={`/shipments/${id}/edit`}>
                  <Pencil className="size-3.5" aria-hidden="true" />
                  Edit
                </Link>
              </Button>
            )}
          </>
        }
      />

      <CaseProgress status={status} completed={completedCount} applicable={applicable} next={locked ? null : nextMilestone} />

      <nav aria-label="Case sections" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
        {tabs.map((t) => (
          <Link
            key={t}
            href={tabHref(t)}
            aria-current={t === tab ? "page" : undefined}
            scroll={false}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors",
              t === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {TAB_LABELS[t]}
            {tabCount[t] !== undefined && <span className="tabular rounded-full bg-muted px-1.5 text-xs text-muted-foreground">{tabCount[t]}</span>}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="shadow-surface xl:col-span-2">
              <CardHeader>
                <CardTitle className="text-sm">Booking, vessel and cargo</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Booking reference">{s.booking_reference}</Field>
                  <Field label="Shipping line">{s.shipping_lines?.name}</Field>
                  <Field label="Bill of lading">{s.bill_of_lading_no}</Field>
                  <Field label="Case owner">{nameOf(s.assigned_to)}</Field>
                </dl>
                <dl className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Vessel / voyage">
                    {s.vessel_schedules ? (
                      <Link href={`/vessels/${s.vessel_schedules.id}`} className="text-primary hover:underline">
                        {s.vessel_name} · {s.voyage_number}
                      </Link>
                    ) : s.vessel_name ? (
                      `${s.vessel_name}${s.voyage_number ? ` · ${s.voyage_number}` : ""}`
                    ) : null}
                  </Field>
                  <Field label="Port of loading">{s.port_of_loading}</Field>
                  <Field label="Port of discharge">{s.port_of_discharge}</Field>
                  <Field label="Final destination">{s.final_destination}</Field>
                  <Field label="ETD">{s.etd ? fmtDate(s.etd) : null}</Field>
                  <Field label="ETA">{s.eta ? fmtDate(s.eta) : null}</Field>
                  <Field label="Actual arrival">{s.ata ? fmtDate(s.ata) : null}</Field>
                  <Field label="Shipment date">{s.shipment_date ? fmtDate(s.shipment_date) : null}</Field>
                </dl>
                {s.vessel_schedules?.berthing_status && (
                  <dl className="grid gap-4 rounded-md border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="case-vessel-status">
                    <Field label="Vessel at Tema">
                      <StatusBadge
                        tone={BERTHING_STATUS_TONES[s.vessel_schedules.berthing_status] ?? "neutral"}
                        label={`${BERTHING_STATUS_LABELS[s.vessel_schedules.berthing_status] ?? s.vessel_schedules.berthing_status}${s.vessel_schedules.berth ? ` · ${s.vessel_schedules.berth}` : ""}`}
                      />
                    </Field>
                    <Field label={s.vessel_schedules.atb ? "Berthed" : "Expected berthing"}>
                      {s.vessel_schedules.atb ?? s.vessel_schedules.etb ? fmtDateTime(s.vessel_schedules.atb ?? s.vessel_schedules.etb) : null}
                    </Field>
                    {direction === "export" ? (
                      <>
                        <Field label="Booking cut-off">{s.vessel_schedules.booking_cutoff ? fmtDateTime(s.vessel_schedules.booking_cutoff) : null}</Field>
                        <Field label="Gate closes">{s.vessel_schedules.gate_closes ? fmtDateTime(s.vessel_schedules.gate_closes) : null}</Field>
                      </>
                    ) : (
                      <Field label="Vessel ETD">{s.vessel_schedules.etd ? fmtDateTime(s.vessel_schedules.etd) : null}</Field>
                    )}
                    <div className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
                      From the MPS berthing schedule{s.vessel_schedules.last_verified_at ? `, checked ${fmtDateTime(s.vessel_schedules.last_verified_at)}` : ""}. Dates on this case follow the vessel automatically while the case is open.
                    </div>
                  </dl>
                )}
                <dl className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Quantity">{s.quantity !== null ? `${num.format(s.quantity)} ${s.quantity_unit ?? ""}` : null}</Field>
                  <Field label="Gross weight">{s.gross_weight_kg !== null ? `${num.format(Number(s.gross_weight_kg))} kg` : null}</Field>
                  <Field label="Volume">{s.volume_cbm !== null ? `${num.format(Number(s.volume_cbm))} m³` : null}</Field>
                  <Field label="Incoterm">{s.incoterm}</Field>
                </dl>
                {s.internal_notes && (
                  <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                    <p className="text-xs font-medium text-muted-foreground">Internal notes (staff only)</p>
                    <p className="whitespace-pre-wrap">{s.internal_notes}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card className="shadow-surface">
                <CardHeader>
                  <CardTitle className="text-sm">Operational status</CardTitle>
                  <CardDescription>
                    {completedCount} of {applicable} milestones completed{s.completed_at ? ` · completed ${fmtDateTime(s.completed_at)}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {canManage ? (
                    <StatusControl shipmentId={id} next={[...STATUS_TRANSITIONS[status]]} />
                  ) : (
                    <p className="text-sm text-muted-foreground">Only staff who manage {direction} shipments can change the status.</p>
                  )}
                </CardContent>
              </Card>
              {request && (
                <Card className="shadow-surface" data-testid="case-origin">
                  <CardHeader>
                    <CardTitle className="text-sm">Requested by the client</CardTitle>
                    <CardDescription>
                      {request.request_number} · {fmtDateTime(request.submitted_at)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {request.client_notes && <p className="whitespace-pre-wrap text-muted-foreground">&ldquo;{request.client_notes}&rdquo;</p>}
                    <Link href={`/bookings/${request.id}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                      View the original request
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>

          <Section id="parties-heading" title="Stakeholders" icon={Users} description="Everyone involved in this shipment: shipper, consignee, haulier, depot, clearing agent… Staff only.">
            {parties.length === 0 ? (
              <p className="text-sm text-muted-foreground">No stakeholders recorded yet.</p>
            ) : (
              <ul className="divide-y rounded-md border" aria-label="Stakeholders">
                {parties.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm" data-testid="party">
                    <StatusBadge tone="neutral" label={PARTY_ROLE_LABELS[p.role as PartyRole] ?? p.role} dot={false} />
                    <span className="font-medium">{p.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {[p.contact_person, p.phone, p.email, p.notes].filter(Boolean).join(" · ")}
                    </span>
                    {canManage && !locked && (
                      <form action={removePartyAction} className="ml-auto">
                        <input type="hidden" name="shipmentId" value={id} />
                        <input type="hidden" name="partyId" value={p.id} />
                        <Button type="submit" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" aria-label={`Remove ${p.name}`}>
                          Remove
                        </Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canManage && !locked && <PartyForm shipmentId={id} />}
          </Section>
        </>
      )}

      {tab === "milestones" && (
        <Section id="milestones-heading" title="Milestones" icon={ListChecks} description="Required milestones must be completed before the shipment can be completed. Optional ones can be marked not applicable.">
          {milestones.length === 0 ? (
            <p className="text-sm text-muted-foreground">No milestones on this shipment.</p>
          ) : (
            <ol className="divide-y rounded-md border" aria-label="Milestones">
              {milestones.map((m) => {
                const canEdit = !locked && (canManage || m.responsible_id === ctx.userId);
                return (
                  <li key={m.id} className="space-y-2 px-3 py-3" data-testid="milestone">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{m.name}</span>
                      {m.is_required ? <StatusBadge tone="info" label="Required" dot={false} /> : <StatusBadge tone="neutral" label="Optional" dot={false} />}
                      <StatusBadge tone={MILESTONE_STATUS_TONES[m.status as MilestoneStatus]} label={MILESTONE_STATUS_LABELS[m.status as MilestoneStatus]} />
                      <span className="text-xs text-muted-foreground">
                        {nameOf(m.responsible_id) ? `Responsible: ${nameOf(m.responsible_id)}` : "No one responsible"}
                        {m.due_on ? ` · due ${fmtDate(m.due_on)}` : ""}
                        {m.completed_at ? ` · completed ${fmtDateTime(m.completed_at)} by ${nameOf(m.completed_by) ?? "—"}` : ""}
                      </span>
                      {canManage && !locked && !m.template_id && (
                        <form action={removeMilestoneAction} className="ml-auto">
                          <input type="hidden" name="shipmentId" value={id} />
                          <input type="hidden" name="milestoneId" value={m.id} />
                          <Button type="submit" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground">
                            Remove
                          </Button>
                        </form>
                      )}
                    </div>
                    {canEdit ? (
                      <MilestoneEditor
                        shipmentId={id}
                        canManage={canManage}
                        staff={staff}
                        milestone={{ id: m.id, name: m.name, isRequired: m.is_required, status: m.status, responsibleId: m.responsible_id, dueOn: m.due_on, notes: m.notes }}
                      />
                    ) : (
                      m.notes && <p className="text-sm text-muted-foreground">{m.notes}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {canManage && !locked && <AddMilestoneForm shipmentId={id} />}
        </Section>
      )}

      {tab === "containers" && (
        <Section
          id="containers-heading"
          title="Containers"
          icon={Container}
          description="Movement history, free time and demurrage / detention (days only). The client sees the container numbers in their portal."
          action={
            tracking.length > 0 ? (
              <Button asChild variant="outline" className="h-8">
                <a href={`/api/shipments/${id}/containers`} download>
                  <FileDown className="size-4" aria-hidden="true" />
                  Container list (PDF)
                </a>
              </Button>
            ) : undefined
          }
        >
          {tracking.length === 0 ? (
            <p className="text-sm text-muted-foreground">No containers on this shipment yet.</p>
          ) : (
            <ul className="space-y-3" aria-label="Containers">
              {tracking.map((c) => {
                const cEvents = events.filter((e) => e.container_id === c.container_id);
                const order = CONTAINER_EVENT_ORDER[direction];
                const done = new Set(cEvents.filter((e) => !e.voided_at).map((e) => e.event_type));
                const suggested = order.find((t) => !done.has(t));
                return (
                  <li key={c.shipment_container_id} className="space-y-3 rounded-md border p-3" data-testid="container">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular font-semibold">{c.container_number}</span>
                      <span className="text-xs text-muted-foreground">
                        {c.size_type}
                        {c.seal_number ? ` · seal ${c.seal_number}` : ""}
                        {c.last_event ? ` · last: ${label(CONTAINER_EVENT_LABELS, c.last_event)}` : ""}
                      </span>
                      <StatusBadge
                        tone={DEADLINE_STATE_TONES[(c.demurrage_state ?? "not_tracked") as DeadlineState]}
                        label={`Demurrage: ${label(DEADLINE_STATE_LABELS, c.demurrage_state)}${c.demurrage_free_until ? ` (free until ${fmtDate(c.demurrage_free_until)}${c.demurrage_days ? `, ${c.demurrage_days} days over` : ""})` : ""}`}
                      />
                      <StatusBadge
                        tone={DEADLINE_STATE_TONES[(c.detention_state ?? "not_tracked") as DeadlineState]}
                        label={`Detention: ${label(DEADLINE_STATE_LABELS, c.detention_state)}${c.detention_free_until ? ` (free until ${fmtDate(c.detention_free_until)}${c.detention_days ? `, ${c.detention_days} days over` : ""})` : ""}`}
                      />
                      {canManage && !locked && cEvents.every((e) => e.voided_at) && (
                        <span className="ml-auto">
                          <UnlinkContainerForm shipmentId={id} shipmentContainerId={c.shipment_container_id} containerNumber={c.container_number} />
                        </span>
                      )}
                    </div>
                    {cEvents.length > 0 && (
                      <ol className="space-y-1 text-sm" aria-label={`Movements of ${c.container_number}`}>
                        {cEvents.map((e) => (
                          <li key={e.id} className={e.voided_at ? "text-muted-foreground line-through" : undefined}>
                            <span className="tabular">{fmtDateTime(e.occurred_at)}</span> — {label(CONTAINER_EVENT_LABELS, e.event_type)}
                            {e.location ? ` · ${e.location}` : ""}
                            {e.voided_at ? (
                              <span className="ml-2 text-xs no-underline">(voided: {e.void_reason})</span>
                            ) : (
                              canManage && !locked && <VoidEventForm shipmentId={id} eventId={e.id} />
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                    {canManage && !locked && (
                      <ContainerEventForm shipmentId={id} containerId={c.container_id} containerNumber={c.container_number} suggested={suggested as ContainerEventType | undefined} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!locked && hasPermission(ctx.permissions, "containers.record") && (
            <p className="text-sm">
              <Link href={`/depot?case=${id}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                Record containers at the depot
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </p>
          )}
          {canManage && !locked && (
            <div className="rounded-md border border-dashed p-3">
              <p className="mb-2 text-sm font-medium">Add a container</p>
              <LinkContainerForm shipmentId={id} shippingLines={lines} />
            </div>
          )}
        </Section>
      )}

      {tab === "documents" && canDocs && (
          <Section id="documents-heading" title="Supporting documents" icon={FileText} description="Documents marked \"Client can see\" appear in the client's portal; internal ones stay with your team. Downloads are audited.">
            {docs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No documents uploaded.</p>
            ) : (
              <ul className="divide-y rounded-md border" aria-label="Documents">
                {docs.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    <a href={`/api/documents/${d.id}`} className="font-medium text-primary hover:underline">
                      {d.title}
                    </a>
                    <span className="text-xs text-muted-foreground">
                      {label(DOCUMENT_TYPE_LABELS, d.document_type)} · {d.file_name} · {Math.max(1, Math.round(d.size_bytes / 1024))} KB
                      {d.milestone_id ? ` · ${milestones.find((m) => m.id === d.milestone_id)?.name ?? "milestone"}` : ""}
                    </span>
                    <StatusBadge tone={d.client_visible ? "success" : "neutral"} label={d.client_visible ? "Client can see" : "Internal"} />
                    {canUpload && (
                      <form action={setDocumentClientVisibilityAction} className="ml-auto">
                        <input type="hidden" name="shipmentId" value={id} />
                        <input type="hidden" name="documentId" value={d.id} />
                        <input type="hidden" name="visible" value={d.client_visible ? "false" : "true"} />
                        <Button type="submit" variant="ghost" className="h-7 px-2 text-xs" aria-label={`${d.client_visible ? "Hide from client" : "Share with client"}: ${d.title}`}>
                          {d.client_visible ? "Hide from client" : "Share with client"}
                        </Button>
                      </form>
                    )}
                    {canUpload && (
                      <form action={deleteDocumentAction}>
                        <input type="hidden" name="shipmentId" value={id} />
                        <input type="hidden" name="documentId" value={d.id} />
                        <Button type="submit" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground">
                          Delete
                        </Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canUpload && <DocumentUploadForm companyId={ctx.company.id} shipmentId={id} milestones={milestoneOptions} />}
          </Section>
      )}

      {tab === "customs" && canCustoms && (
        <CustomsPanel
          companyId={ctx.company.id}
          shipmentId={id}
          direction={direction}
          cancelled={status === "cancelled"}
          canManage={hasPermission(ctx.permissions, "compliance.manage")}
        />
      )}

      {tab === "paperwork" && (
        <PaperworkPanel shipmentId={id} direction={direction} locked={locked} canManage={hasPermission(ctx.permissions, "documents.manage")} />
      )}

      {tab === "expenses" && canFinance && (
        <ShipmentExpenses companyId={ctx.company.id} shipmentId={id} canManage={hasPermission(ctx.permissions, "finance.manage")} locked={status === "cancelled"} />
      )}

      {tab === "tasks" && canTasks && (
          <Section
            id="tasks-heading"
            title="Tasks"
            icon={ListChecks}
            action={
              hasPermission(ctx.permissions, "tasks.manage") ? (
                <Button asChild variant="outline" className="h-8">
                  <Link href={`/tasks?shipment=${id}#new-task`}>Add task</Link>
                </Button>
              ) : undefined
            }
          >
            {tasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tasks linked to this shipment.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm">
                {tasks.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="font-medium">{t.title}</span>
                    <StatusBadge tone={isTaskOverdue(t) ? "danger" : t.status === "done" ? "success" : "neutral"} label={isTaskOverdue(t) ? "Overdue" : TASK_STATUS_LABELS[t.status as TaskStatus]} />
                    <span className="text-xs text-muted-foreground">
                      {nameOf(t.assigned_to) ?? "Unassigned"}
                      {t.due_at ? ` · due ${fmtDateTime(t.due_at)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
      )}

      {tab === "activity" && (
        <Section id="activity-heading" title="Activity history" icon={History} description="Everything that happened on this case: the client request, status changes, milestones, container movements, documents, tasks and stakeholders.">
          {activity.length === 0 ? (
            <EmptyState icon={History} title="No activity yet" />
          ) : (
            <ol className="space-y-2 text-sm" aria-label="Activity history">
              {activity.slice(0, 200).map((a, i) => (
                <li key={i} className="flex flex-col gap-0.5 border-l-2 border-primary/20 pl-3 sm:flex-row sm:gap-3">
                  <time className="tabular shrink-0 text-xs text-muted-foreground sm:w-40" dateTime={a.at}>
                    {fmtDateTime(a.at)}
                  </time>
                  <div>
                    <p>{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {nameOf(a.actorId) ?? "System"}
                      {a.detail ? ` · ${a.detail}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}
    </div>
  );
}
