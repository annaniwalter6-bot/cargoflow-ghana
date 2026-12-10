import type { PdfCompany } from "@/features/invoices/pdf";
import { GREY, M, NAVY, RIGHT, Writer, reportDate, reportDateTime } from "@/features/reports/shipment-report";
import { PdfDocument } from "@/lib/pdf/simple-pdf";

import { CONTAINER_EVENT_LABELS, DIRECTION_LABELS, label, type Direction } from "./constants";

/**
 * Container list for one shipment (PDF): booking, B/L, vessel and every
 * container with its size, seal and latest movement. Staff download it from the
 * case file, clients from their portal; both read only stored records.
 */

export interface ContainerListRow {
  number: string;
  sizeType: string;
  seal: string | null;
  lastEvent: string | null;
  lastEventAt: string | null;
  location: string | null;
}

export interface ContainerListData {
  reference: string;
  direction: string;
  client: string;
  commodity: string;
  bookingReference: string | null;
  billOfLading: string | null;
  shippingLine: string | null;
  vessel: string | null;
  portOfLoading: string | null;
  portOfDischarge: string | null;
  etd: string | null;
  eta: string | null;
  containers: ContainerListRow[];
  generatedAt: Date;
}

export const teu = (sizeType: string) => (sizeType.startsWith("20") ? 1 : 2);

export function containerListFileName(reference: string): string {
  return `${reference.replace(/[^A-Za-z0-9_-]/g, "-") || "shipment"}-containers.pdf`;
}

/** One line per container type, e.g. "2 x 40HC, 1 x 20GP (5 TEU)". */
export function containerSummary(rows: Pick<ContainerListRow, "sizeType">[]): string {
  if (rows.length === 0) return "No containers recorded yet";
  const bySize = new Map<string, number>();
  for (const r of rows) bySize.set(r.sizeType, (bySize.get(r.sizeType) ?? 0) + 1);
  const parts = [...bySize.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s, n]) => `${n} x ${s}`);
  return `${parts.join(", ")} (${rows.reduce((t, r) => t + teu(r.sizeType), 0)} TEU)`;
}

export function renderContainerListPdf(data: ContainerListData, company: PdfCompany): Uint8Array {
  const doc = new PdfDocument(`Container list ${data.reference}`);
  const companyName = company.legal_name || company.name;
  const w = new Writer(doc, `${companyName} · ${data.reference} · container list as at ${reportDateTime(data.generatedAt)}`);

  doc.text(M, w.y, companyName, { font: "bold", size: 14, color: NAVY });
  doc.text(RIGHT, w.y, "CONTAINER LIST", { font: "bold", size: 16, color: NAVY, align: "right" });
  w.y += 18;
  const contact = [company.address, company.phone, company.email].filter(Boolean).join(" · ");
  if (contact) {
    doc.text(M, w.y, contact, { size: 8.5, color: GREY });
    w.y += 14;
  }
  w.y += 6;
  doc.text(M, w.y, `${data.reference} · ${label(DIRECTION_LABELS, data.direction as Direction)}`, { font: "bold", size: 11 });
  w.y += 14;
  doc.text(M, w.y, `${data.client} · ${data.commodity}`, { size: 9.5, color: GREY });
  w.y += 8;

  w.heading("Booking and vessel");
  w.facts([
    ["Booking reference", data.bookingReference ?? "-"],
    ["Bill of lading", data.billOfLading ?? "-"],
    ["Shipping line", data.shippingLine ?? "-"],
    ["Vessel / voyage", data.vessel ?? "-"],
    ["Port of loading", data.portOfLoading ?? "-"],
    ["Port of discharge", data.portOfDischarge ?? "-"],
    ["ETD", reportDate(data.etd)],
    ["ETA", reportDate(data.eta)],
  ]);

  w.heading(`Containers (${data.containers.length})`);
  w.paragraph(containerSummary(data.containers), 9, NAVY);
  w.y += 4;
  w.table(
    [
      { title: "#", x: M, width: 16 },
      { title: "Container", x: M + 20, width: 90 },
      { title: "Size", x: M + 115, width: 40 },
      { title: "Seal", x: M + 160, width: 85 },
      { title: "Latest movement", x: M + 250, width: 120 },
      { title: "When / where", x: M + 375, width: RIGHT - M - 375 },
    ],
    data.containers.map((c, i) => [
      String(i + 1),
      c.number,
      c.sizeType,
      c.seal ?? "-",
      c.lastEvent ? label(CONTAINER_EVENT_LABELS, c.lastEvent) : "-",
      [c.lastEventAt ? reportDate(c.lastEventAt) : null, c.location].filter(Boolean).join(" · ") || "-",
    ]),
  );

  w.finish();
  return doc.toBytes();
}
