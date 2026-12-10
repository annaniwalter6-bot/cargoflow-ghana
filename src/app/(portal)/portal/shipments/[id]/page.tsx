import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Container, Download, FileText, Ship } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { containerSummary } from "@/features/shipments/container-list";
import { loadPortalShipment } from "@/features/shipments/container-list-data";
import {
  CONTAINER_EVENT_LABELS,
  DIRECTION_LABELS,
  DOCUMENT_TYPE_LABELS,
  SHIPMENT_STATUS_LABELS,
  SHIPMENT_STATUS_TONES,
  label,
  type Direction,
  type ShipmentStatus,
} from "@/features/shipments/constants";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Shipment" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "—");
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * One of the client's shipments: containers (numbers, seals, latest movement)
 * and every document uploaded on it. Other clients' and cancelled shipments are
 * "not found": the portal database functions return nothing for them.
 */
export default async function PortalShipmentPage({ params }: Props) {
  await requireClient();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const db = await createClient();
  const detail = await loadPortalShipment(db, id);
  if (!detail) notFound();
  const { shipment: s, list, documents } = detail;

  const facts: [string, string][] = [
    ["Booking reference", s.booking_reference ?? "—"],
    ["Bill of lading", s.bill_of_lading_no ?? "—"],
    ["Shipping line", s.shipping_line ?? "—"],
    ["Vessel / voyage", list.vessel ?? "—"],
    ["Route", [s.port_of_loading, s.port_of_discharge, s.final_destination].filter(Boolean).join(" → ") || "—"],
    [s.direction === "export" ? "ETD" : "ETA", fmt(s.direction === "export" ? s.etd : s.eta)],
  ];
  if (s.ata) facts.push(["Arrived", fmt(s.ata)]);

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" className="h-8 px-2">
        <Link href="/portal">
          <ArrowLeft className="size-4" aria-hidden="true" />
          All shipments
        </Link>
      </Button>
      <PageHeader
        eyebrow={`Shipment · ${DIRECTION_LABELS[s.direction as Direction] ?? s.direction}`}
        title={s.reference}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge tone={SHIPMENT_STATUS_TONES[s.status as ShipmentStatus]} label={SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus] ?? s.status} />
            <span>{s.commodity}</span>
          </span>
        }
        actions={
          <Button asChild className="h-9">
            <a href={`/api/portal/shipments/${s.id}/containers`} download>
              <Download className="size-4" aria-hidden="true" />
              Container list (PDF)
            </a>
          </Button>
        }
      />

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Ship className="size-4 text-primary" aria-hidden="true" />
            Booking and vessel
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="tabular">{v}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Container className="size-4 text-primary" aria-hidden="true" />
            Containers ({list.containers.length})
          </CardTitle>
          <CardDescription>{containerSummary(list.containers)}</CardDescription>
        </CardHeader>
        <CardContent>
          {list.containers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Container numbers appear here as soon as they are recorded at the depot.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm" aria-label="Containers on this shipment">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Container</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Size</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Seal</th>
                    <th scope="col" className="py-2 font-medium">Latest movement</th>
                  </tr>
                </thead>
                <tbody>
                  {list.containers.map((c) => (
                    <tr key={c.number} className="border-b last:border-0" data-testid="portal-container">
                      <td className="tabular py-2 pr-3 font-mono font-semibold">{c.number}</td>
                      <td className="py-2 pr-3">{c.sizeType}</td>
                      <td className="py-2 pr-3">{c.seal ?? "—"}</td>
                      <td className="py-2">
                        {c.lastEvent ? label(CONTAINER_EVENT_LABELS, c.lastEvent) : "—"}
                        {(c.lastEventAt || c.location) && (
                          <span className="block text-xs text-muted-foreground">
                            {[c.lastEventAt ? dtFmt.format(new Date(c.lastEventAt)) : null, c.location].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <FileText className="size-4 text-primary" aria-hidden="true" />
            Documents ({documents.length})
          </CardTitle>
          <CardDescription>Documents your forwarder has shared with you for this shipment.</CardDescription>
        </CardHeader>
        <CardContent>
          {documents.length === 0 ? (
            <p className="text-sm text-muted-foreground">No documents yet.</p>
          ) : (
            <ul className="divide-y rounded-md border" aria-label="Documents for this shipment">
              {documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm" data-testid="portal-document">
                  <a href={`/api/portal/documents/${d.id}`} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                    <Download className="size-3.5" aria-hidden="true" />
                    {d.title}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {label(DOCUMENT_TYPE_LABELS, d.document_type)} · {d.file_name} · {kb(d.size_bytes)} · {fmt(d.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
