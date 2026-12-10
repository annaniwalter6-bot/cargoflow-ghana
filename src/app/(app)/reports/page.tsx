import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, CalendarRange, Clock, FileDown, Ship, TrendingUp, Wallet } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { KpiCard } from "@/components/data/kpi-card";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { COMPLIANCE_STAGE_LABELS, COMPLIANCE_STAGE_TONES, type ComplianceStage } from "@/features/compliance/constants";
import { todayGh } from "@/features/dashboard/metrics";
import { loadFinanceDashboard } from "@/features/finance-dashboard/data";
import { moneyString } from "@/features/invoices/constants";
import { VGM_ENABLED } from "@/features/paperwork/constants";
import { SEASON_LABELS, SEASON_PRESETS, monthLabel, monthsBetween, parseSeason, seasonHref, type SeasonReport } from "@/features/reports/period";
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
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const ghs = (v: number | string | null | undefined) => formatMoney(moneyString(v), "GHS");
const n = (v: number | null | undefined) => new Intl.NumberFormat("en-GB").format(Number(v ?? 0));
const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "—");
const longFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtLong = (d: string) => longFmt.format(new Date(`${d}T00:00:00Z`));

const VIEWS = ["live", "season"] as const;
type View = (typeof VIEWS)[number];

export default async function ReportsPage({ searchParams }: Props) {
  const guard = await checkPermission("reports.operational.view", "reports.financial.view");
  if (!guard.allowed) return <AccessDenied title="Reports" />;
  const { ctx } = guard;
  const sp = await searchParams;
  const view: View = sp.view === "live" || (!sp.view && !sp.season) ? "live" : "season";
  const today = todayGh();
  const season = parseSeason(sp, today);
  const canOps = hasPermission(ctx.permissions, "reports.operational.view");
  const canFin = hasPermission(ctx.permissions, "reports.financial.view") && hasPermission(ctx.permissions, "finance.view");
  const db = await createClient();

  const seasonLink = seasonHref(season);
  const tabHref = (v: View) => (v === "live" ? "/reports?view=live" : `${seasonLink}${seasonLink.includes("?") ? "&" : "?"}view=season`);

  return (
    <div className="space-y-5">
      <PageHeader title="Reports" description="Every live shipment at a glance, and totals for any season." />
      <nav aria-label="Report" className="flex gap-1 border-b">
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={tabHref(v)}
            aria-current={view === v ? "page" : undefined}
            className={cn(
              "inline-flex h-10 items-center border-b-2 px-3 text-sm font-medium",
              view === v ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {v === "live" ? "Live shipments" : "Season report"}
          </Link>
        ))}
      </nav>
      {view === "live" ? <LiveOverview companyId={ctx.company.id} db={db} canFin={canFin} /> : <SeasonView companyId={ctx.company.id} db={db} season={season} canOps={canOps} canFin={canFin} />}
    </div>
  );
}

type Db = Awaited<ReturnType<typeof createClient>>;

async function LiveOverview({ companyId, db, canFin }: { companyId: string; db: Db; canFin: boolean }) {
  const { data: ships } = await db
    .from("shipments")
    .select("id, reference, direction, status, priority, commodity, eta, etd, vessel_name, created_at, clients(name)")
    .eq("company_id", companyId)
    .in("status", [...ACTIVE_STATUSES])
    .order("created_at", { ascending: false })
    .limit(300);
  const list = ships ?? [];
  const ids = list.map((s) => s.id);
  const [milestonesRes, complianceRes, linksRes, vgmRes] = ids.length
    ? await Promise.all([
        db.from("shipment_milestones").select("shipment_id, name, status, due_on, sort_order").in("shipment_id", ids).in("status", ["pending", "in_progress"]).order("sort_order"),
        db.rpc("shipment_compliance", { p_company_id: companyId }).select("shipment_id, stage").in("shipment_id", ids),
        db.from("shipment_containers").select("shipment_id").in("shipment_id", ids),
        db.from("container_vgm").select("shipment_id, status").in("shipment_id", ids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const nextMilestone = new Map<string, { name: string; due_on: string | null }>();
  for (const m of (milestonesRes.data ?? []) as { shipment_id: string; name: string; due_on: string | null }[]) {
    if (!nextMilestone.has(m.shipment_id)) nextMilestone.set(m.shipment_id, m);
  }
  const stage = new Map(((complianceRes.data ?? []) as { shipment_id: string; stage: string }[]).map((c) => [c.shipment_id, c.stage as ComplianceStage]));
  const boxes = new Map<string, number>();
  for (const l of (linksRes.data ?? []) as { shipment_id: string }[]) boxes.set(l.shipment_id, (boxes.get(l.shipment_id) ?? 0) + 1);
  const verified = new Map<string, number>();
  for (const v of (vgmRes.data ?? []) as { shipment_id: string; status: string }[]) if (v.status === "accepted") verified.set(v.shipment_id, (verified.get(v.shipment_id) ?? 0) + 1);
  const today = todayGh();
  const overdueMilestones = [...nextMilestone.values()].filter((m) => m.due_on && m.due_on < today).length;
  const count = (f: (s: (typeof list)[number]) => boolean) => list.filter(f).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Live shipments" icon={Ship} value={n(list.length)} caption={`${n(count((s) => s.direction === "import"))} imports · ${n(count((s) => s.direction === "export"))} exports`} />
        <KpiCard title="Booked, not started" icon={CalendarRange} value={n(count((s) => s.status === "booked"))} caption="Waiting for work to begin" />
        <KpiCard title="On hold" icon={Clock} value={n(count((s) => s.status === "on_hold"))} caption="Need a decision or the client" />
        <KpiCard title="Next step overdue" icon={TrendingUp} value={n(overdueMilestones)} caption="Next milestone past its due date" />
      </div>
      {list.length === 0 ? (
        <EmptyState icon={Ship} title="No live shipments" description="Open cases appear here as soon as they are booked." />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-surface">
          <table className="w-full text-sm" aria-label="Live shipments">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Shipment</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Next step</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">Vessel</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Customs & port</th>
                <th className="px-3 py-2 text-right font-medium">Containers</th>
                <th className="px-3 py-2 text-right font-medium">
                  <span className="sr-only">Report</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((s) => {
                const next = nextMilestone.get(s.id);
                const st = stage.get(s.id);
                const total = boxes.get(s.id) ?? 0;
                const late = next?.due_on && next.due_on < today;
                return (
                  <tr key={s.id} data-testid="live-shipment" className="align-top">
                    <td className="px-3 py-2">
                      <Link href={`/shipments/${s.id}`} className="tabular font-medium text-primary hover:underline">
                        {s.reference}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {DIRECTION_LABELS[s.direction as Direction]} · {s.clients?.name} · {s.commodity}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge tone={SHIPMENT_STATUS_TONES[s.status as ShipmentStatus]} label={SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus]} />
                        {(s.priority === "high" || s.priority === "urgent") && <StatusBadge tone={PRIORITY_TONES[s.priority as Priority]} label={PRIORITY_LABELS[s.priority as Priority]} dot={false} />}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2 md:table-cell">
                      {next ? (
                        <span className={cn(late && "text-danger")}>
                          {next.name}
                          {next.due_on ? <span className="text-xs text-muted-foreground"> · due {fmt(next.due_on)}</span> : null}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">All milestones done</span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 lg:table-cell">
                      {s.vessel_name ?? <span className="text-muted-foreground">—</span>}
                      <p className="text-xs text-muted-foreground">{s.direction === "export" ? `ETD ${fmt(s.etd)}` : `ETA ${fmt(s.eta)}`}</p>
                    </td>
                    <td className="hidden px-3 py-2 md:table-cell">{st ? <StatusBadge tone={COMPLIANCE_STAGE_TONES[st]} label={COMPLIANCE_STAGE_LABELS[st]} /> : "—"}</td>
                    <td className="tabular px-3 py-2 text-right">
                      {total}
                      {VGM_ENABLED && s.direction === "export" && total > 0 && <p className="text-xs text-muted-foreground">VGM {verified.get(s.id) ?? 0}/{total}</p>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <a href={`/api/shipments/${s.id}/report`} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" aria-label={`Download the report for ${s.reference}`}>
                        <FileDown className="size-3.5" aria-hidden="true" />
                        PDF
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Shows booked, in-progress and on-hold cases (up to 300, newest first).{canFin ? " The PDF report includes the shipment's revenue, costs and margin." : ""}
      </p>
    </div>
  );
}

async function SeasonView({ companyId, db, season, canOps, canFin }: { companyId: string; db: Db; season: ReturnType<typeof parseSeason>; canOps: boolean; canFin: boolean }) {
  const [opsRes, fin] = await Promise.all([
    canOps ? db.rpc("season_report", { p_company_id: companyId, p_from: season.from, p_to: season.to }) : Promise.resolve({ data: null }),
    canFin ? loadFinanceDashboard(db, companyId, season.from, season.to) : Promise.resolve(null),
  ]);
  const ops = (opsRes.data ?? null) as unknown as SeasonReport | null;
  const months = monthsBetween(season.from, season.to);
  const byMonth = new Map((ops?.by_month ?? []).map((m) => [m.month, m]));
  const maxMonth = Math.max(1, ...months.map((m) => (byMonth.get(m)?.import ?? 0) + (byMonth.get(m)?.export ?? 0)));
  const revenue = fin ? Number(fin.invoiced.services_base) : 0;
  const shipmentCost = fin ? Number(fin.expenses.shipment_base) : 0;
  const operating = fin ? Number(fin.expenses.operating_base) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <nav aria-label="Season" className="flex flex-wrap gap-1">
          {SEASON_PRESETS.filter((p) => p !== "custom").map((p) => (
            <Link
              key={p}
              href={`${seasonHref({ preset: p })}${p === "this_year" ? "?view=season" : "&view=season"}`}
              aria-current={season.preset === p ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm",
                season.preset === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {SEASON_LABELS[p]}
            </Link>
          ))}
        </nav>
        <form action="/reports" className="flex flex-wrap items-end gap-2" aria-label="Custom season">
          <input type="hidden" name="view" value="season" />
          <input type="hidden" name="season" value="custom" />
          <label className="space-y-1 text-xs text-muted-foreground">
            From
            <Input type="date" name="from" defaultValue={season.from} className="h-8" />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            To
            <Input type="date" name="to" defaultValue={season.to} className="h-8" />
          </label>
          <Button type="submit" variant="outline" className="h-8">
            Show
          </Button>
        </form>
      </div>
      <p className="text-sm text-muted-foreground" data-testid="season-range">
        {SEASON_LABELS[season.preset]}: {fmtLong(season.from)} to {fmtLong(season.to)}. Shipments count in the period they were booked.
      </p>

      {ops && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard title="Shipments" icon={Ship} value={n(ops.shipments.total)} caption={`${n(ops.shipments.import)} imports · ${n(ops.shipments.export)} exports`} />
            <KpiCard title="Containers" icon={Boxes} value={n(ops.containers.count)} caption={`${n(ops.containers.teu)} TEU`} />
            <KpiCard title="FCL / LCL" icon={CalendarRange} value={`${n(ops.shipments.fcl)} / ${n(ops.shipments.lcl)}`} caption="Full container / groupage" />
            <KpiCard
              title="Average turnaround"
              icon={Clock}
              value={ops.turnaround_days !== null ? `${ops.turnaround_days} days` : "—"}
              caption={ops.turnaround_days !== null ? "Booked to completed" : "No completed shipments in this season"}
            />
          </div>

          <Card className="shadow-surface">
            <CardHeader>
              <CardTitle className="text-sm">Shipments per month</CardTitle>
              <CardDescription>Imports and exports booked each month, with containers in TEU.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5" aria-label="Shipments per month">
                {months.map((m) => {
                  const row = byMonth.get(m);
                  const imp = row?.import ?? 0;
                  const exp = row?.export ?? 0;
                  return (
                    <li key={m} className="grid grid-cols-[4rem_1fr_7rem] items-center gap-3 text-sm">
                      <span className="text-xs text-muted-foreground">{monthLabel(m)}</span>
                      <span className="flex h-4 overflow-hidden rounded bg-muted" role="img" aria-label={`${monthLabel(m)}: ${imp} imports, ${exp} exports`}>
                        <span className="h-full bg-primary" style={{ width: `${(imp / maxMonth) * 100}%` }} />
                        <span className="h-full bg-primary/45" style={{ width: `${(exp / maxMonth) * 100}%` }} />
                      </span>
                      <span className="tabular text-right text-xs text-muted-foreground">
                        {imp + exp} · {n(row?.teu ?? 0)} TEU
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 flex gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-primary" aria-hidden="true" /> Imports
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-primary/45" aria-hidden="true" /> Exports
                </span>
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <RankTable title="Top clients" rows={ops.top_clients.map((c) => ({ key: c.id, name: c.name, shipments: c.shipments, teu: c.teu, href: `/clients/${c.id}` }))} />
            <RankTable title="By shipping line" rows={ops.by_shipping_line.map((l) => ({ key: l.name, name: l.name, shipments: l.shipments, teu: l.teu }))} />
          </div>
        </>
      )}

      {canFin && fin && (
        <Card className="shadow-surface" data-testid="season-finance">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Wallet className="size-4 text-primary" aria-hidden="true" />
              Money in this season
            </CardTitle>
            <CardDescription>GHS at each document&apos;s recorded rate. Revenue is invoiced services (issued invoices, excluding tax and disbursements).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Forwarding revenue" value={ghs(revenue)} />
              <Stat label="Shipment costs" value={ghs(shipmentCost)} />
              <Stat label="Gross margin" value={ghs(revenue - shipmentCost)} tone={revenue - shipmentCost < 0 ? "danger" : "success"} />
              <Stat label="Operating costs" value={ghs(operating)} />
              <Stat label="Payments received" value={ghs(fin.received.total_base)} />
              <Stat label="Outstanding now" value={ghs(fin.receivables.total_base)} />
              <Stat label="Overdue now" value={ghs(fin.overdue.total_base)} tone={fin.overdue.count > 0 ? "danger" : undefined} />
              <Stat label="Client disbursements" value={ghs(fin.expenses.disbursement_base)} />
            </dl>
            {fin.shipments.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label="Shipment profitability">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1.5 font-medium">Shipment</th>
                      <th className="py-1.5 text-right font-medium">Revenue</th>
                      <th className="py-1.5 text-right font-medium">Costs</th>
                      <th className="py-1.5 text-right font-medium">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {fin.shipments.map((s) => {
                      const margin = Number(s.revenue_base) - Number(s.cost_base);
                      return (
                        <tr key={s.id}>
                          <td className="py-1.5">
                            <Link href={`/shipments/${s.id}?tab=expenses`} className="tabular font-medium text-primary hover:underline">
                              {s.reference}
                            </Link>
                            <span className="text-xs text-muted-foreground"> · {s.client_name}</span>
                          </td>
                          <td className="tabular py-1.5 text-right">{ghs(s.revenue_base)}</td>
                          <td className="tabular py-1.5 text-right">{ghs(s.cost_base)}</td>
                          <td className={cn("tabular py-1.5 text-right font-medium", margin < 0 && "text-danger")}>{ghs(margin)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-muted-foreground">Shipments with invoices or expenses in this season (top 25 by revenue). Figures are all-time for each shipment.</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "danger" | "success" }) {
  return (
    <div className="rounded-md border bg-muted/30 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("tabular text-base font-semibold", tone === "danger" && "text-danger", tone === "success" && "text-success")}>{value}</dd>
    </div>
  );
}

function RankTable({ title, rows }: { title: string; rows: { key: string; name: string; shipments: number; teu: number; href?: string }[] }) {
  return (
    <Card className="shadow-surface">
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No shipments in this season.</p>
        ) : (
          <table className="w-full text-sm" aria-label={title}>
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1.5 font-medium">Name</th>
                <th className="py-1.5 text-right font-medium">Shipments</th>
                <th className="py-1.5 text-right font-medium">TEU</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="py-1.5">
                    {r.href ? (
                      <Link href={r.href} className="text-primary hover:underline">
                        {r.name}
                      </Link>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td className="tabular py-1.5 text-right">{n(r.shipments)}</td>
                  <td className="tabular py-1.5 text-right">{n(r.teu)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
