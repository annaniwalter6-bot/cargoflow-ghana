import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Plus, Upload } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { shippingLineOptions } from "@/features/shipments/queries";
import {
  BERTHING_FILTERS,
  VESSEL_VIEWS,
  andOfOrs,
  departedFilter,
  notDepartedFilter,
  parseVesselListParams,
  searchGroup,
  vesselListHref,
  vesselWindow,
} from "@/features/vessels/list-params";
import { BERTHING_STATUS_LABELS, BERTHING_STATUS_TONES } from "@/features/vessels/mps-berthing";
import { SOURCE_LABELS, type ScheduleSourceId } from "@/features/vessels/providers";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Vessel Schedules" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = {
  id: string;
  vessel_name: string;
  voyage_number: string;
  port: string;
  terminal: string | null;
  eta: string | null;
  etd: string | null;
  ata: string | null;
  atd: string | null;
  source: string;
  last_verified_at: string | null;
  berth: string | null;
  berthing_status: string | null;
  booking_cutoff: string | null;
  gate_closes: string | null;
  voyage_out: string | null;
  shipping_lines: { name: string } | null;
};

const dt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const f = (v: string | null) => (v ? dt.format(new Date(v)) : "—");

export default async function VesselsPage({ searchParams }: Props) {
  const guard = await checkPermission("vessels.view");
  if (!guard.allowed) return <AccessDenied title="Vessel Schedules" />;
  const { ctx } = guard;
  const p = parseVesselListParams(await searchParams);
  const canManage = hasPermission(ctx.permissions, "vessels.manage");
  const w = vesselWindow(new Date());

  const db = await createClient();
  const lines = await shippingLineOptions(db, ctx.company.id);
  // Typing a line's name ("Maersk", "Hapag") also finds every vessel that line operates.
  const qLower = p.q.toLowerCase();
  const matchingLineIds = p.q ? lines.filter((l) => l.label.toLowerCase().includes(qLower)).map((l) => l.value) : [];

  let query = db
    .from("vessel_schedules")
    .select(
      "id, vessel_name, voyage_number, voyage_out, port, terminal, eta, etd, ata, atd, source, last_verified_at, berth, berthing_status, booking_cutoff, gate_closes, shipping_lines(name)",
    )
    .eq("company_id", ctx.company.id);
  const groups: string[] = [searchGroup(p.q, matchingLineIds)];
  if (p.view === "current") {
    query = query.is("atd", null);
    groups.push(notDepartedFilter(w.departedBefore));
  }
  if (p.view === "upcoming") query = query.is("ata", null).gte("eta", w.upcomingFrom).lte("eta", w.upcomingTo);
  if (p.view === "in_port") {
    query = query.not("ata", "is", null).is("atd", null);
    groups.push(notDepartedFilter(w.departedBefore));
  }
  if (p.view === "past") groups.push(departedFilter(w.departedBefore));
  const or = andOfOrs(groups);
  if (or) query = query.or(or);
  if (p.port) query = query.ilike("port", `%${p.port}%`);
  if (p.lineId) query = query.eq("shipping_line_id", p.lineId);
  if (p.status) query = query.eq("berthing_status", p.status);
  if (p.gateSoon) query = query.gte("gate_closes", w.now).lte("gate_closes", w.gateTo);
  query = p.gateSoon
    ? query.order("gate_closes", { ascending: true })
    : query.order("eta", { ascending: p.view !== "past", nullsFirst: false });

  const [{ data }, { data: runs }] = await Promise.all([
    query.limit(300),
    db
      .from("schedule_import_runs")
      .select("status, generated_at, email_received_at, message, created_at")
      .eq("company_id", ctx.company.id)
      .eq("source", "mps_email")
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const rows = (data ?? []) as Row[];
  const lastImported = (runs ?? []).find((r) => r.status === "imported");
  const lastRun = runs?.[0];
  const filtered = Boolean(p.q || p.port || p.lineId || p.status || p.gateSoon || p.view !== "current");

  const columns: DataTableColumn<Row>[] = [
    {
      key: "vessel",
      header: "Vessel / voyage",
      cell: (r) => (
        <Link href={`/vessels/${r.id}`} className="font-medium text-primary hover:underline">
          {r.vessel_name} · {r.voyage_number}
          {r.voyage_out && r.voyage_out !== r.voyage_number ? ` / ${r.voyage_out}` : ""}
        </Link>
      ),
    },
    {
      key: "status",
      header: "At port",
      cell: (r) =>
        r.berthing_status ? (
          <span className="inline-flex flex-col gap-0.5">
            <StatusBadge tone={BERTHING_STATUS_TONES[r.berthing_status] ?? "neutral"} label={BERTHING_STATUS_LABELS[r.berthing_status] ?? r.berthing_status} />
            {r.berth && <span className="text-xs text-muted-foreground">{r.berth}</span>}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { key: "line", header: "Line", headerClassName: "hidden md:table-cell", className: "hidden md:table-cell", cell: (r) => r.shipping_lines?.name ?? "—" },
    { key: "port", header: "Port / terminal", cell: (r) => `${r.port}${r.terminal ? ` · ${r.terminal}` : ""}` },
    { key: "eta", header: "ETA", className: "tabular whitespace-nowrap", cell: (r) => f(r.eta) },
    { key: "etd", header: "ETD", className: "tabular whitespace-nowrap hidden lg:table-cell", headerClassName: "hidden lg:table-cell", cell: (r) => f(r.etd) },
    { key: "ata", header: "Arrived", className: "tabular whitespace-nowrap", cell: (r) => f(r.ata) },
    {
      key: "cutoff",
      header: "Gate closes",
      className: "tabular whitespace-nowrap hidden xl:table-cell",
      headerClassName: "hidden xl:table-cell",
      cell: (r) => (
        <span className="inline-flex flex-col">
          <span>{f(r.gate_closes)}</span>
          {r.booking_cutoff && <span className="text-xs text-muted-foreground">booking {f(r.booking_cutoff)}</span>}
        </span>
      ),
    },
    { key: "atd", header: "Departed", className: "tabular whitespace-nowrap hidden lg:table-cell", headerClassName: "hidden lg:table-cell", cell: (r) => f(r.atd) },
    {
      key: "source",
      header: "Source / verified",
      headerClassName: "hidden md:table-cell",
      className: "hidden md:table-cell",
      cell: (r) => (
        <span className="inline-flex flex-col">
          <StatusBadge tone="neutral" label={SOURCE_LABELS[r.source as ScheduleSourceId] ?? r.source} dot={false} />
          <span className="text-xs text-muted-foreground">{r.last_verified_at ? `verified ${f(r.last_verified_at)}` : "not verified"}</span>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Vessel Schedules"
        description="Port calls from the shared MPS Tema berthing schedule, your CSV imports and staff entries. Always confirm critical dates with the carrier or port."
        actions={
          canManage ? (
            <>
              <Button asChild variant="outline" className="h-9">
                <Link href="/vessels/import">
                  <Upload className="size-4" aria-hidden="true" />
                  Import CSV
                </Link>
              </Button>
              <Button asChild className="h-9">
                <Link href="/vessels/new">
                  <Plus className="size-4" aria-hidden="true" />
                  Add schedule
                </Link>
              </Button>
            </>
          ) : undefined
        }
      />

      {lastRun && (
        <div
          data-testid="mps-import-status"
          className={
            lastRun.status === "failed"
              ? "rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger"
              : "rounded-md border bg-card px-3 py-2 text-sm"
          }
        >
          {lastImported ? (
            <p>
              <span className="font-medium">MPS Tema berthing schedule</span> shared by CargoFlow and updated automatically · report printed{" "}
              <span className="tabular">{f(lastImported.generated_at)}</span>
              {lastImported.message ? ` · ${lastImported.message}` : ""}
            </p>
          ) : (
            <p className="font-medium">No MPS berthing schedule has been imported yet.</p>
          )}
          {lastRun.status !== "imported" && lastRun.message && (
            <p className={lastRun.status === "failed" ? "" : "text-xs text-muted-foreground"}>
              Latest email ({f(lastRun.email_received_at ?? lastRun.created_at)}): {lastRun.message}
            </p>
          )}
        </div>
      )}

      <form method="get" role="search" aria-label="Filter vessel schedules" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]">
        <input
          name="q"
          defaultValue={p.q}
          maxLength={100}
          placeholder="Vessel, voyage, IMO or shipping line"
          aria-label="Search schedules"
          className="h-9 rounded-md border border-input bg-card px-2.5 text-sm"
        />
        <select name="line" defaultValue={p.lineId ?? ""} aria-label="Shipping line" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          <option value="">All shipping lines</option>
          {lines.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={p.status ?? ""} aria-label="Status at port" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          <option value="">Any status</option>
          {BERTHING_FILTERS.map((st) => (
            <option key={st} value={st}>
              {BERTHING_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        <select name="when" defaultValue={p.view} aria-label="Time window" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          {Object.entries(VESSEL_VIEWS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <Button type="submit" variant="outline" className="h-9">
            Apply
          </Button>
          {filtered && (
            <Link href="/vessels" className="text-sm text-muted-foreground hover:text-foreground">
              Clear
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2 lg:col-span-5">
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" name="gate" value="48h" defaultChecked={p.gateSoon} className="size-4 rounded border-input" />
            Gate closes within 48 hours
          </label>
          <input name="port" defaultValue={p.port} maxLength={100} placeholder="Port" aria-label="Filter by port" className="h-8 w-36 rounded-md border border-input bg-card px-2.5 text-sm" />
          <span className="text-xs text-muted-foreground" data-testid="vessel-count">
            {rows.length === 300 ? "Showing the first 300 vessels" : `${rows.length} vessel${rows.length === 1 ? "" : "s"}`}
          </span>
          {!p.gateSoon && (
            <Link href={vesselListHref({ ...p, gateSoon: true })} className="text-xs font-medium text-primary hover:underline">
              Show cut-offs in the next 48 hours
            </Link>
          )}
        </div>
      </form>

      <DataTable
        caption="Vessel schedules"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        empty={
          <EmptyState
            icon={CalendarClock}
            title={filtered ? "No vessels match these filters" : "No current vessel schedules"}
            description={filtered ? "Try another shipping line, status or time window." : "Schedules from the shared MPS Tema schedule, CSV imports and staff entries appear here."}
          />
        }
      />
    </div>
  );
}
