import type { Metadata } from "next";
import {
  CheckCircle2,
  CircleAlert,
  CircleSlash,
  Container,
  HandCoins,
  ListChecks,
  ReceiptText,
  Ship,
  TrendingUp,
  Users,
} from "lucide-react";

import { KpiCard } from "@/components/data/kpi-card";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

export default async function DashboardPage() {
  const ctx = await requireStaff();
  const canSeeClients = hasPermission(ctx.permissions, "clients.view");
  // Financial KPIs are only ever rendered for roles holding financial permissions.
  const canSeeFinance = hasAnyPermission(ctx.permissions, ["finance.view", "reports.financial.view"]);

  const [health, activeClients] = await Promise.all([
    checkSupabaseHealth(),
    canSeeClients ? countActiveClients(ctx.company.id) : Promise.resolve(undefined),
  ]);
  const formatCount = new Intl.NumberFormat("en-GH");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="Management Dashboard"
        description="Shipment, client and financial KPIs fill in as the operational modules are delivered. Nothing on this page is sample data."
      />

      <section aria-labelledby="ops-kpis" className="space-y-3">
        <h2 id="ops-kpis" className="text-sm font-semibold">
          Operations
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {canSeeClients && (
            <KpiCard
              title="Active clients"
              icon={Users}
              value={activeClients === undefined ? undefined : formatCount.format(activeClients)}
              caption="Client accounts with status Active"
              source="Clients module"
            />
          )}
          <KpiCard title="Active shipments" icon={Ship} source="Delivered with shipments in Phase 2" />
          <KpiCard title="Containers at port" icon={Container} source="Delivered with containers in Phase 2" />
          <KpiCard title="Open tasks" icon={ListChecks} source="Delivered with tasks in Phase 3" />
        </div>
      </section>

      {canSeeFinance && (
        <section aria-labelledby="finance-kpis" className="space-y-3">
          <h2 id="finance-kpis" className="text-sm font-semibold">
            Finance
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <KpiCard title="Forwarding revenue (month)" icon={TrendingUp} financial source="Delivered with the finance core in Phase 4" />
            <KpiCard title="Outstanding receivables" icon={ReceiptText} financial source="Delivered with invoicing in Phase 5" />
            <KpiCard title="Recoverable disbursements" icon={HandCoins} financial source="Delivered with the finance core in Phase 4" />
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
            <CardDescription>Phase 1 — tenancy, sign-in, roles and audit</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            Company workspaces, staff sign-in, role-based access, client records and the audit log are in
            place. Shipments, containers and documents arrive in the next phases; their figures stay empty
            until real records exist.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
