import type { Metadata } from "next";
import Link from "next/link";
import { FileBadge, ShieldCheck } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  COMPLIANCE_STAGE_LABELS,
  COMPLIANCE_STAGE_TONES,
  DECLARATION_STATUS_LABELS,
  PERMIT_STATUS_LABELS,
  PERMIT_STATUS_TONES,
  PERMIT_TYPE_LABELS,
  labelOf,
  type ComplianceStage,
  type PermitStatus,
} from "@/features/compliance/constants";
import { STAGE_GROUPS, complianceHref, groupOf, parseComplianceParams, permitNeedsAttention, type StageGroup } from "@/features/compliance/list-params";
import { DIRECTION_LABELS, type Direction } from "@/features/shipments/constants";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Customs & Port" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = {
  shipment_id: string;
  reference: string;
  direction: string;
  commodity: string;
  client: string;
  declaration_number: string | null;
  declaration_status: string | null;
  stage: ComplianceStage;
  permits_pending: number;
  permits_problem: number;
  next_expiry: string | null;
  eta: string | null;
  etd: string | null;
};

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "—");
const todayGh = () => new Date(Date.now()).toLocaleDateString("en-CA", { timeZone: "Africa/Accra" });

const COLUMNS: DataTableColumn<Row>[] = [
  {
    key: "reference",
    header: "Shipment",
    cell: (r) => (
      <div className="leading-tight">
        <Link href={`/shipments/${r.shipment_id}?tab=customs`} className="tabular font-medium text-primary hover:underline">
          {r.reference}
        </Link>
        <p className="text-[0.8125rem] text-muted-foreground">
          {DIRECTION_LABELS[r.direction as Direction] ?? r.direction} · {r.client}
        </p>
      </div>
    ),
  },
  {
    key: "stage",
    header: "Stage",
    cell: (r) => <StatusBadge tone={COMPLIANCE_STAGE_TONES[r.stage]} label={COMPLIANCE_STAGE_LABELS[r.stage]} />,
  },
  {
    key: "declaration",
    header: "Declaration",
    headerClassName: "hidden md:table-cell",
    className: "hidden md:table-cell",
    cell: (r) =>
      r.declaration_number ? (
        <div className="leading-tight">
          <p className="tabular">{r.declaration_number}</p>
          <p className="text-[0.8125rem] text-muted-foreground">{labelOf(DECLARATION_STATUS_LABELS, r.declaration_status)}</p>
        </div>
      ) : (
        <span className="text-muted-foreground">{r.declaration_status === "draft" ? "Draft" : "—"}</span>
      ),
  },
  {
    key: "permits",
    header: "Permits",
    cell: (r) =>
      r.permits_problem > 0 ? (
        <StatusBadge tone="danger" label={`${r.permits_problem} refused / expired`} />
      ) : r.permits_pending > 0 ? (
        <StatusBadge tone="warning" label={`${r.permits_pending} pending`} />
      ) : r.next_expiry ? (
        <span className="text-[0.8125rem] text-muted-foreground">Valid to {fmt(r.next_expiry)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "dates",
    header: "ETA / ETD",
    headerClassName: "hidden lg:table-cell",
    className: "hidden lg:table-cell tabular text-muted-foreground",
    cell: (r) => (r.direction === "import" ? `ETA ${fmt(r.eta)}` : `ETD ${fmt(r.etd)}`),
  },
];

export default async function CompliancePage({ searchParams }: Props) {
  const guard = await checkPermission("compliance.view");
  if (!guard.allowed) return <AccessDenied title="Customs & Port" />;
  const { ctx } = guard;
  const p = parseComplianceParams(await searchParams);
  const db = await createClient();
  const today = todayGh();

  let clientIds: string[] = [];
  if (p.q) {
    const { data } = await db.from("clients").select("id").eq("company_id", ctx.company.id).ilike("name", `%${p.q}%`).limit(50);
    clientIds = (data ?? []).map((c) => c.id);
  }

  let query = db
    .from("shipment_compliance")
    .select("shipment_id, reference, direction, commodity, client_id, declaration_number, declaration_status, stage, permits_pending, permits_problem, next_expiry, eta, etd")
    .eq("company_id", ctx.company.id)
    .in("shipment_status", ["booked", "in_progress", "on_hold"])
    .order("reference", { ascending: false })
    .limit(300);
  if (p.direction) query = query.eq("direction", p.direction);
  if (p.q) {
    const like = `"%${p.q}%"`;
    const parts = [`reference.ilike.${like}`, `commodity.ilike.${like}`, `declaration_number.ilike.${like}`];
    if (clientIds.length) parts.push(`client_id.in.(${clientIds.join(",")})`);
    query = query.or(parts.join(","));
  }

  const [overviewRes, permitsRes] = await Promise.all([
    query,
    db
      .from("shipment_permits")
      .select("id, permit_type, description, status, expires_on, issuing_agency, shipment_id, shipments!inner(reference, status)")
      .eq("company_id", ctx.company.id)
      .in("shipments.status", ["booked", "in_progress", "on_hold"])
      .order("expires_on", { ascending: true, nullsFirst: true })
      .limit(300),
  ]);

  const raw = overviewRes.data ?? [];
  const ids = [...new Set(raw.map((r) => r.client_id).filter((x): x is string => Boolean(x)))];
  const { data: clients } = ids.length ? await db.from("clients").select("id, name").in("id", ids) : { data: [] as { id: string; name: string }[] };
  const clientName = new Map((clients ?? []).map((c) => [c.id, c.name]));

  const all: Row[] = raw.map((r) => ({
    shipment_id: r.shipment_id ?? "",
    reference: r.reference ?? "",
    direction: r.direction ?? "",
    commodity: r.commodity ?? "",
    client: (r.client_id && clientName.get(r.client_id)) || "—",
    declaration_number: r.declaration_number,
    declaration_status: r.declaration_status,
    stage: (r.stage ?? "not_declared") as ComplianceStage,
    permits_pending: r.permits_pending ?? 0,
    permits_problem: r.permits_problem ?? 0,
    next_expiry: r.next_expiry,
    eta: r.eta,
    etd: r.etd,
  }));
  const counts = Object.fromEntries(Object.keys(STAGE_GROUPS).map((g) => [g, 0])) as Record<StageGroup, number>;
  for (const r of all) counts[groupOf(r.stage)] += 1;
  const rows = p.group ? all.filter((r) => groupOf(r.stage) === p.group) : all;

  type PermitRow = { id: string; permit_type: string; description: string | null; status: string; expires_on: string | null; issuing_agency: string | null; shipment_id: string; shipments: { reference: string } | null };
  const attention = ((permitsRes.data ?? []) as unknown as PermitRow[]).filter((x) => permitNeedsAttention(x, today)).slice(0, 50);
  const filtered = Boolean(p.q || p.direction || p.group);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Customs & Port"
        description="ICUMS declarations, permits and release status for every open shipment. References and dates only; duty and port charges are recorded under finance."
      />

      <nav aria-label="Customs stages" className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {(Object.entries(STAGE_GROUPS) as [StageGroup, (typeof STAGE_GROUPS)[StageGroup]][]).map(([key, g]) => (
          <Link
            key={key}
            href={complianceHref({ ...p, group: p.group === key ? null : key })}
            aria-current={p.group === key ? "true" : undefined}
            className={cn(
              "rounded-lg border bg-card px-3 py-2.5 shadow-surface transition-colors hover:border-primary/40",
              p.group === key && "border-primary ring-1 ring-primary/30",
            )}
          >
            <p className="text-xs font-medium text-muted-foreground">{g.label}</p>
            <p className={cn("tabular text-xl font-semibold", key === "action_needed" && counts[key] > 0 && "text-danger")}>{counts[key]}</p>
          </Link>
        ))}
      </nav>

      <form method="get" role="search" aria-label="Filter customs" className="flex flex-wrap items-center gap-2">
        {p.group && <input type="hidden" name="stage" value={p.group} />}
        <input
          name="q"
          defaultValue={p.q}
          maxLength={100}
          placeholder="Shipment, goods, declaration or client"
          aria-label="Search customs"
          className="h-9 min-w-64 flex-1 rounded-md border border-input bg-card px-2.5 text-sm"
        />
        <select name="direction" defaultValue={p.direction ?? ""} aria-label="Imports or exports" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          <option value="">Imports and exports</option>
          <option value="import">Imports</option>
          <option value="export">Exports</option>
        </select>
        <Button type="submit" variant="outline" className="h-9">
          Apply
        </Button>
        {filtered && (
          <Link href="/compliance" className="text-sm text-muted-foreground hover:text-foreground">
            Clear
          </Link>
        )}
      </form>

      <DataTable
        caption="Open shipments: customs and release"
        columns={COLUMNS}
        rows={rows}
        getRowKey={(r) => r.shipment_id}
        empty={
          <EmptyState
            icon={ShieldCheck}
            title={filtered ? "No shipments match these filters" : "No open shipments"}
            description={filtered ? "Try another stage or search." : "Open shipments appear here with their customs and release stage."}
          />
        }
      />

      <section aria-labelledby="permits-attention" className="space-y-3">
        <div className="flex items-center gap-2">
          <FileBadge className="size-4 text-primary" aria-hidden="true" />
          <h2 id="permits-attention" className="text-sm font-semibold">
            Permits needing attention
          </h2>
          <span className="text-xs text-muted-foreground">Pending, refused, expired, or expiring within 30 days</span>
        </div>
        {attention.length === 0 ? (
          <p className="rounded-md border bg-card px-3 py-2 text-sm text-muted-foreground">No permits need attention.</p>
        ) : (
          <ul className="divide-y rounded-md border bg-card text-sm" aria-label="Permits needing attention">
            {attention.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <Link href={`/shipments/${x.shipment_id}?tab=customs`} className="tabular font-medium text-primary hover:underline">
                  {x.shipments?.reference ?? "—"}
                </Link>
                <span>{x.permit_type === "other" ? (x.description ?? "Other permit") : labelOf(PERMIT_TYPE_LABELS, x.permit_type)}</span>
                <StatusBadge tone={PERMIT_STATUS_TONES[x.status as PermitStatus]} label={labelOf(PERMIT_STATUS_LABELS, x.status)} />
                {x.expires_on && (
                  <span className={cn("text-xs", x.expires_on < today ? "text-danger" : "text-muted-foreground")}>
                    {x.expires_on < today ? "Expired" : "Expires"} {fmt(x.expires_on)}
                  </span>
                )}
                {x.issuing_agency && <span className="text-xs text-muted-foreground">{x.issuing_agency}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
