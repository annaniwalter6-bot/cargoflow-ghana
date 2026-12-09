import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Plus, Upload } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { sanitizeSearch } from "@/features/shipments/schemas";
import { BERTHING_STATUS_LABELS, BERTHING_STATUS_TONES } from "@/features/vessels/mps-berthing";
import { SOURCE_LABELS, type ScheduleSourceId } from "@/features/vessels/providers";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Vessel Schedules" };

type Props = { searchParams: Promise<{ q?: string; when?: string; port?: string }> };

const WHEN = { upcoming: "Arriving next 14 days", in_port: "In port / arrived, not departed", past: "Departed", all: "All" } as const;
type When = keyof typeof WHEN;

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
  const sp = await searchParams;
  const q = sanitizeSearch(sp.q ?? "");
  const port = sanitizeSearch(sp.port ?? "");
  const when: When = sp.when && sp.when in WHEN ? (sp.when as When) : "upcoming";
  const canManage = hasPermission(ctx.permissions, "vessels.manage");

  const db = await createClient();
  let query = db
    .from("vessel_schedules")
    .select(
      "id, vessel_name, voyage_number, voyage_out, port, terminal, eta, etd, ata, atd, source, last_verified_at, berth, berthing_status, booking_cutoff, gate_closes, shipping_lines(name)",
    )
    .eq("company_id", ctx.company.id);
  const now = new Date();
  if (when === "upcoming") query = query.is("ata", null).gte("eta", new Date(now.getTime() - 86_400_000).toISOString()).lte("eta", new Date(now.getTime() + 14 * 86_400_000).toISOString());
  if (when === "in_port") query = query.not("ata", "is", null).is("atd", null);
  if (when === "past") query = query.not("atd", "is", null);
  if (q) query = query.or(`vessel_name.ilike.%${q}%,voyage_number.ilike.%${q}%,imo_number.ilike.%${q}%,manifest_reference.ilike.%${q}%`);
  if (port) query = query.ilike("port", `%${port}%`);
  const [{ data }, { data: runs }] = await Promise.all([
    query.order("eta", { ascending: when !== "past", nullsFirst: false }).limit(300),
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
        description="Port calls from the daily MPS berthing schedule email, CSV imports and staff entries. Always confirm critical dates with the carrier or port."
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
              <span className="font-medium">MPS berthing schedule</span> updated automatically from email · report printed{" "}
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

      <form method="get" role="search" className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input name="q" defaultValue={q} maxLength={100} placeholder="Vessel, voyage, IMO, manifest" aria-label="Search schedules" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm sm:w-72" />
        <input name="port" defaultValue={port} maxLength={100} placeholder="Port" aria-label="Filter by port" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm sm:w-40" />
        <select name="when" defaultValue={when} aria-label="Time window" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          {Object.entries(WHEN).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" className="h-9">
          Apply
        </Button>
      </form>

      <DataTable
        caption="Vessel schedules"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        empty={<EmptyState icon={CalendarClock} title="No schedules in this view" description={canManage ? "Add a schedule or import a CSV." : "Schedules entered by your colleagues will appear here."} />}
      />
    </div>
  );
}
