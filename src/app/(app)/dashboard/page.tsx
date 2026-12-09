import type { Metadata } from "next";
import Link from "next/link";
import {
  AlarmClock,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  CircleSlash,
  Clock,
  Container,
  HandCoins,
  ListChecks,
  Receipt,
  ReceiptText,
  Ship,
  TrendingUp,
  Users,
} from "lucide-react";

import { KpiCard } from "@/components/data/kpi-card";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOperationalMetrics, todayGh } from "@/features/dashboard/metrics";
import { loadFinanceDashboard } from "@/features/finance-dashboard/data";
import { presetRange } from "@/features/finance-dashboard/period";
import { moneyString } from "@/features/invoices/constants";
import { formatMoney } from "@/lib/money";
import { requireStaff } from "@/lib/auth/guards";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { checkSupabaseHealth, type SupabaseHealth } from "@/lib/supabase/health";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

function DatabaseStatus({ health }: { health: SupabaseHealth }) {
  if (health.status === "reachable") {
    return (
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 size-4 text-success" aria-hidden="true" />
        <div className="space-y-1">
          <StatusBadge tone="success" label="Connected" />
          <p className="text-sm text-muted-foreground">
            Supabase Auth responded in <span className="tabular">{health.latencyMs} ms</span>
            {health.authVersion ? ` (GoTrue ${health.authVersion})` : ""}.
          </p>
        </div>
      </div>
    );
  }
  if (health.status === "not_configured") {
    return (
      <div className="flex items-start gap-3">
        <CircleSlash className="mt-0.5 size-4 text-neutral-tone" aria-hidden="true" />
        <div className="space-y-1">
          <StatusBadge tone="neutral" label="Not configured" />
          <p className="text-sm text-muted-foreground">
            Supabase environment variables are not set. See <code className="ref-code">docs/environment.md</code>.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3">
      <CircleAlert className="mt-0.5 size-4 text-danger" aria-hidden="true" />
      <div className="space-y-1">
        <StatusBadge tone="danger" label="Unreachable" />
        <p className="text-sm text-muted-foreground">{health.reason}.</p>
      </div>
    </div>
  );
}

/** Real count of active clients (RLS-scoped). `undefined` when unavailable. */
async function countActiveClients(companyId: string): Promise<number | undefined> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("clients")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("status", "active");
  return error || count === null ? undefined : count;
}

const fmt = new Intl.NumberFormat("en-GH");
const n = (v: number | undefined) => (v === undefined ? undefined : fmt.format(v));

export default async function DashboardPage() {
  const ctx = await requireStaff();
  const canSeeClients = hasPermission(ctx.permissions, "clients.view");
  const canSeeShipments = hasPermission(ctx.permissions, "shipments.view");
  const canSeeVessels = hasPermission(ctx.permissions, "vessels.view");
  // Financial KPIs are only ever rendered for roles holding financial permissions.
  const canSeeFinance = hasAnyPermission(ctx.permissions, ["finance.view", "reports.financial.view"]);

  // Finance figures need finance.view (the database function refuses everyone else).
  const canSeeFinanceFigures = hasPermission(ctx.permissions, "finance.view");
  const month = presetRange("this_month", todayGh());
  const [health, activeClients, m, fin] = await Promise.all([
    checkSupabaseHealth(),
    canSeeClients ? countActiveClients(ctx.company.id) : Promise.resolve(undefined),
    getOperationalMetrics(ctx),
    canSeeFinanceFigures ? createClient().then((db) => loadFinanceDashboard(db, ctx.company.id, month.from, month.to)) : Promise.resolve(null),
  ]);
  const ghs = (v: number | undefined) => (v === undefined ? undefined : formatMoney(moneyString(v), "GHS"));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="Management Dashboard"
        description="Live figures from your company's records. Nothing on this page is sample data."
      />

      {canSeeShipments && (
        <section aria-labelledby="ops-kpis" className="space-y-3">
          <h2 id="ops-kpis" className="text-sm font-semibold">
            Operations
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link href="/shipments?direction=import&status=active" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <KpiCard title="Active import shipments" icon={Ship} value={n(m.activeImports)} caption="Booked, in progress or on hold" />
            </Link>
            <Link href="/shipments?direction=export&status=active" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <KpiCard title="Active export shipments" icon={Ship} value={n(m.activeExports)} caption="Booked, in progress or on hold" />
            </Link>
            <Link href="/shipments?status=completed" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <KpiCard title="Completed shipments" icon={CheckCircle2} value={n(m.completedLast30)} caption="Completed in the last 30 days" />
            </Link>
            <Link href="/shipments?status=active&sort=eta&dir=asc" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <KpiCard title="Delayed shipments" icon={Clock} value={n(m.delayedShipments)} caption="Active, ETA passed, no actual arrival" />
            </Link>
            <Link href="/containers?view=in_transit" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <KpiCard title="Containers in transit" icon={Container} value={n(m.containersInTransit)} caption="Loaded, not yet discharged" />
            </Link>
            <Link href="/containers?view=alerts" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <KpiCard title="Container deadline alerts" icon={AlarmClock} value={n(m.containerAlerts)} caption="Free time overdue or due within 3 days" />
            </Link>
            {canSeeVessels && (
              <Link href="/vessels?when=upcoming" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <KpiCard title="Upcoming vessel arrivals" icon={CalendarClock} value={n(m.upcomingArrivals)} caption="ETA within the next 7 days" />
              </Link>
            )}
            <Link href={m.overdueTasksAreMine ? "/tasks?view=mine" : "/tasks?view=overdue"} className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <KpiCard title={m.overdueTasksAreMine ? "My overdue tasks" : "Overdue tasks"} icon={ListChecks} value={n(m.overdueTasks)} caption="Past deadline and not done" />
            </Link>
            {canSeeClients && (
              <Link href="/clients?status=active" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <KpiCard title="Active clients" icon={Users} value={n(activeClients)} caption="Client accounts with status Active" />
              </Link>
            )}
          </div>
        </section>
      )}

      {canSeeFinance && (
        <section aria-labelledby="finance-kpis" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="finance-kpis" className="text-sm font-semibold">
              Finance <span className="font-normal text-muted-foreground">· this month, in GHS</span>
            </h2>
            {canSeeFinanceFigures && (
              <Link href="/dashboard/finance" className="text-sm font-medium text-primary hover:underline">
                Open financial dashboard
              </Link>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Forwarding revenue (month)"
              icon={TrendingUp}
              financial
              value={ghs(fin?.invoiced.services_base)}
              caption="Service lines of invoices issued this month"
              source="Requires finance access"
            />
            <KpiCard
              title="Payments received (month)"
              icon={Receipt}
              financial
              value={ghs(fin?.received.total_base)}
              caption={fin ? `${n(fin.received.count)} client payment(s) this month` : undefined}
              source="Requires finance access"
            />
            <KpiCard
              title="Outstanding receivables"
              icon={ReceiptText}
              financial
              value={ghs(fin?.receivables.total_base)}
              caption={fin ? `${n(fin.receivables.count)} open invoice(s), ${n(fin.overdue.count)} overdue` : undefined}
              source="Requires finance access"
            />
            <KpiCard
              title="Recoverable disbursements (month)"
              icon={HandCoins}
              financial
              value={ghs(fin?.expenses.disbursement_base)}
              caption="Paid on clients' behalf this month"
              source="Requires finance access"
            />
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="shadow-surface lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-sm">System status</CardTitle>
            <CardDescription>Live check performed on page load.</CardDescription>
          </CardHeader>
          <CardContent>
            <DatabaseStatus health={health} />
          </CardContent>
        </Card>

        <Card className="shadow-surface lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm">Delivery status</CardTitle>
            <CardDescription>Phase 4 — finance screens (awaiting acceptance)</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            Shipments, milestone workflows, containers, vessel schedules and tasks are live. Invoicing,
            approvals, client payments and the financial dashboard use the recorded finance data.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
