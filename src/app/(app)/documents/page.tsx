import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Upload } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { QuickDocumentUpload, type ShipmentChoice } from "@/features/documents/components/quick-upload";
import {
  DOCUMENT_PERIODS,
  documentListHref,
  documentSearchFilter,
  formatFileSize,
  parseDocumentListParams,
  periodStart,
} from "@/features/documents/list-params";
import { DIRECTION_LABELS, DOCUMENT_TYPES, DOCUMENT_TYPE_LABELS, label, type Direction } from "@/features/shipments/constants";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = {
  id: string;
  title: string;
  document_type: string;
  file_name: string;
  size_bytes: number;
  created_at: string;
  client_visible: boolean;
  shipment_id: string;
  shipments: { reference: string; direction: string; clients: { name: string } | null } | null;
  profiles: { full_name: string; email: string } | null;
};

const LIMIT = 200;
const dt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Accra" });

const COLUMNS: DataTableColumn<Row>[] = [
  {
    key: "title",
    header: "Document",
    cell: (d) => (
      <div className="min-w-0 leading-tight">
        <a href={`/api/documents/${d.id}`} className="font-medium text-primary hover:underline">
          {d.title}
        </a>
        <p className="truncate text-[0.8125rem] text-muted-foreground">
          {d.file_name} · {formatFileSize(d.size_bytes)}
        </p>
      </div>
    ),
  },
  { key: "type", header: "Type", cell: (d) => label(DOCUMENT_TYPE_LABELS, d.document_type) },
  {
    key: "client",
    header: "Client view",
    cell: (d) => <StatusBadge tone={d.client_visible ? "success" : "neutral"} label={d.client_visible ? "Client can see" : "Internal"} />,
  },
  {
    key: "shipment",
    header: "Shipment",
    cell: (d) =>
      d.shipments ? (
        <div className="leading-tight">
          <Link href={`/shipments/${d.shipment_id}?tab=documents`} className="tabular font-medium text-primary hover:underline">
            {d.shipments.reference}
          </Link>
          <p className="text-[0.8125rem] text-muted-foreground">
            {label(DIRECTION_LABELS, d.shipments.direction as Direction)}
            {d.shipments.clients?.name ? ` · ${d.shipments.clients.name}` : ""}
          </p>
        </div>
      ) : (
        "—"
      ),
  },
  {
    key: "uploaded",
    header: "Uploaded",
    headerClassName: "hidden md:table-cell",
    className: "hidden md:table-cell text-muted-foreground",
    cell: (d) => (
      <div className="leading-tight">
        <p className="tabular">{dt.format(new Date(d.created_at))}</p>
        <p className="text-[0.8125rem]">{d.profiles?.full_name || d.profiles?.email || "—"}</p>
      </div>
    ),
  },
];

export default async function DocumentsPage({ searchParams }: Props) {
  const guard = await checkPermission("documents.view");
  if (!guard.allowed) return <AccessDenied title="Documents" />;
  const { ctx } = guard;
  const p = parseDocumentListParams(await searchParams);
  const canUpload = hasPermission(ctx.permissions, "documents.manage");
  const db = await createClient();

  // Search also finds documents by shipment reference, booking number, commodity or client.
  let shipmentIds: string[] = [];
  if (p.q) {
    const like = `"%${p.q}%"`;
    const [byShipment, byClient] = await Promise.all([
      db
        .from("shipments")
        .select("id")
        .eq("company_id", ctx.company.id)
        .or(`reference.ilike.${like},booking_reference.ilike.${like},commodity.ilike.${like}`)
        .limit(100),
      db.from("clients").select("id").eq("company_id", ctx.company.id).ilike("name", `%${p.q}%`).limit(50),
    ]);
    shipmentIds = (byShipment.data ?? []).map((s) => s.id);
    const clientIds = (byClient.data ?? []).map((c) => c.id);
    if (clientIds.length > 0) {
      const { data } = await db.from("shipments").select("id").eq("company_id", ctx.company.id).in("client_id", clientIds).limit(200);
      shipmentIds = [...new Set([...shipmentIds, ...(data ?? []).map((s) => s.id)])];
    }
  }

  let query = db
    .from("shipment_documents")
    .select(
      "id, title, document_type, file_name, size_bytes, created_at, client_visible, shipment_id, shipments!inner(reference, direction, clients(name)), profiles(full_name, email)",
    )
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (p.type) query = query.eq("document_type", p.type);
  if (p.direction) query = query.eq("shipments.direction", p.direction);
  const since = periodStart(p.period, new Date());
  if (since) query = query.gte("created_at", since);
  const search = documentSearchFilter(p.q, shipmentIds);
  if (search) query = query.or(search);

  const [docsRes, openRes] = await Promise.all([
    query,
    canUpload
      ? db
          .from("shipments")
          .select("id, reference, direction, commodity, clients(name)")
          .eq("company_id", ctx.company.id)
          .in("status", ["booked", "in_progress", "on_hold"])
          .order("created_at", { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] as { id: string; reference: string; direction: string; commodity: string; clients: { name: string } | null }[] }),
  ]);

  const rows = (docsRes.data ?? []) as unknown as Row[];
  const choices: ShipmentChoice[] = (openRes.data ?? []).map((s) => ({
    value: s.id,
    label: `${s.reference} · ${s.clients?.name ?? "—"} · ${s.commodity}`,
  }));
  const filtered = Boolean(p.q || p.type || p.direction || p.period !== "all");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Documents"
        description="Every document on your shipments in one place: bills of lading, invoices, packing lists, permits and more. Files are private; downloads use short-lived links and are recorded in the audit log."
      />

      {canUpload && (
        <Card className="shadow-surface">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Upload className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-sm">Upload a document</CardTitle>
            </div>
            <CardDescription>PDF, image, Word, Excel or CSV, up to 20 MB. It is filed on the shipment&apos;s case file; tick whether the client can see it in their portal.</CardDescription>
          </CardHeader>
          <CardContent>
            <QuickDocumentUpload companyId={ctx.company.id} shipments={choices} />
          </CardContent>
        </Card>
      )}

      <form method="get" role="search" aria-label="Filter documents" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]">
        <input
          name="q"
          defaultValue={p.q}
          maxLength={100}
          placeholder="Title, file name, shipment, booking or client"
          aria-label="Search documents"
          className="h-9 rounded-md border border-input bg-card px-2.5 text-sm"
        />
        <select name="type" defaultValue={p.type ?? ""} aria-label="Filter by document type" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          <option value="">All types</option>
          {DOCUMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {DOCUMENT_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select name="direction" defaultValue={p.direction ?? ""} aria-label="Imports or exports" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          <option value="">Imports and exports</option>
          <option value="import">Imports</option>
          <option value="export">Exports</option>
        </select>
        <select name="when" defaultValue={p.period} aria-label="Uploaded" className="h-9 rounded-md border border-input bg-card px-2.5 text-sm">
          {Object.entries(DOCUMENT_PERIODS).map(([k, v]) => (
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
            <Link href={documentListHref({})} className="text-sm text-muted-foreground hover:text-foreground">
              Clear
            </Link>
          )}
        </div>
      </form>

      <p className="text-xs text-muted-foreground" data-testid="document-count">
        {rows.length === LIMIT ? `Showing the latest ${LIMIT} documents` : `${rows.length} document${rows.length === 1 ? "" : "s"}`}
      </p>

      <DataTable
        caption="Documents"
        columns={COLUMNS}
        rows={rows}
        getRowKey={(r) => r.id}
        empty={
          <EmptyState
            icon={FileText}
            title={filtered ? "No documents match these filters" : "No documents yet"}
            description={
              filtered
                ? "Try another type, period or search."
                : canUpload
                  ? "Upload a document above, or from the Documents tab of any shipment."
                  : "Documents uploaded on shipments will appear here."
            }
          />
        }
      />
    </div>
  );
}
