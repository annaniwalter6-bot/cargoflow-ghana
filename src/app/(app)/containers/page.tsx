import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  CONTAINER_EVENT_LABELS,
  DEADLINE_STATE_LABELS,
  DEADLINE_STATE_TONES,
  label,
  type DeadlineState,
} from "@/features/shipments/constants";
import { normalizeContainerNumber } from "@/features/shipments/validators";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Containers" };

type Props = { searchParams: Promise<{ view?: string; q?: string }> };

const VIEWS = {
  alerts: "Alerts (overdue or due soon)",
  active: "On active shipments",
  in_transit: "In transit",
  all: "All",
} as const;
type View = keyof typeof VIEWS;

type Row = {
  shipment_container_id: string;
  shipment_id: string;
  reference: string;
  direction: string;
  shipment_status: string;
  container_number: string;
  size_type: string;
  seal_number: string | null;
  last_event: string | null;
  demurrage_state: string | null;
  demurrage_free_until: string | null;
  demurrage_days: number | null;
  detention_state: string | null;
  detention_free_until: string | null;
  detention_days: number | null;
};

const d = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
const fd = (v: string | null) => (v ? d.format(new Date(`${v}T00:00:00Z`)) : "");

function Deadline({ state, until, days }: { state: string | null; until: string | null; days: number | null }) {
  const s = (state ?? "not_tracked") as DeadlineState;
  return (
    <span className="inline-flex flex-col gap-0.5">
      <StatusBadge tone={DEADLINE_STATE_TONES[s]} label={DEADLINE_STATE_LABELS[s]} />
      {until && (
        <span className="text-xs text-muted-foreground">
          free until {fd(until)}
          {days ? ` · ${days} day${days === 1 ? "" : "s"} over` : ""}
        </span>
      )}
    </span>
  );
}

const COLUMNS: DataTableColumn<Row>[] = [
  { key: "container", header: "Container", cell: (r) => <span className="tabular font-medium">{r.container_number}</span> },
  { key: "size", header: "Size", headerClassName: "hidden sm:table-cell", className: "hidden sm:table-cell", cell: (r) => r.size_type },
  {
    key: "shipment",
    header: "Shipment",
    cell: (r) => (
      <Link href={`/shipments/${r.shipment_id}`} className="tabular text-primary hover:underline">
        {r.reference}
      </Link>
    ),
  },
  { key: "last", header: "Last movement", cell: (r) => (r.last_event ? label(CONTAINER_EVENT_LABELS, r.last_event) : "No movements yet") },
  { key: "dem", header: "Demurrage", cell: (r) => <Deadline state={r.demurrage_state} until={r.demurrage_free_until} days={r.demurrage_days} /> },
  { key: "det", header: "Detention", cell: (r) => <Deadline state={r.detention_state} until={r.detention_free_until} days={r.detention_days} /> },
];

export default async function ContainersPage({ searchParams }: Props) {
  const guard = await checkPermission("shipments.view");
  if (!guard.allowed) return <AccessDenied title="Containers" />;
  const { ctx } = guard;
  const sp = await searchParams;
  const view: View = sp.view && sp.view in VIEWS ? (sp.view as View) : "alerts";
  const q = normalizeContainerNumber(sp.q ?? "").replace(/[^A-Z0-9]/g, "").slice(0, 11);

  const db = await createClient();
  let query = db.from("shipment_container_tracking").select("*").eq("company_id", ctx.company.id);
  if (view === "alerts") query = query.or("demurrage_state.in.(overdue,due_soon),detention_state.in.(overdue,due_soon)");
  if (view === "active" || view === "alerts") query = query.in("shipment_status", ["booked", "in_progress", "on_hold"]);
  if (view === "in_transit") query = query.eq("last_event", "loaded");
  if (q) query = query.ilike("container_number", `%${q}%`);
  const { data } = await query.order("container_number").limit(500);
  const rows = (data ?? []) as Row[];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Containers"
        description="Movement status, free time and demurrage / detention deadlines (counted in Ghana calendar days; no charges are calculated)."
      />
      <nav aria-label="Container views" className="flex flex-wrap items-center gap-2">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <Button key={v} asChild variant={v === view ? "default" : "outline"} className="h-8">
            <Link href={`/containers?view=${v}`} aria-current={v === view ? "page" : undefined}>
              {VIEWS[v]}
            </Link>
          </Button>
        ))}
        <form method="get" role="search" className="ml-auto flex gap-2">
          <input type="hidden" name="view" value={view} />
          <input name="q" defaultValue={q} maxLength={15} placeholder="Container number" aria-label="Search containers" className="h-8 rounded-md border border-input bg-card px-2.5 text-sm uppercase" />
        </form>
      </nav>
      <DataTable
        caption="Containers"
        columns={COLUMNS}
        rows={rows}
        getRowKey={(r) => r.shipment_container_id}
        empty={<EmptyState icon={Container} title={view === "alerts" ? "No container deadlines need attention" : "No containers in this view"} description="Add containers and record movements from a shipment's page." />}
      />
    </div>
  );
}
