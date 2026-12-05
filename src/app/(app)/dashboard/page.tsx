import type { Metadata } from "next";
import { CheckCircle2, CircleAlert, CircleSlash } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { checkSupabaseHealth, type SupabaseHealth } from "@/lib/supabase/health";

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

export default async function DashboardPage() {
  const health = await checkSupabaseHealth();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="Management Dashboard"
        description="Shipment, client and financial KPIs will appear here as the operational modules are delivered. Nothing on this page is sample data."
      />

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
            <CardDescription>Phase 0 — foundation</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            The application shell, design system, database tooling and test harness are in place.
            Sign-in, company tenancy and role-based access arrive in Phase 1; until then no
            business data can be stored or displayed.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
