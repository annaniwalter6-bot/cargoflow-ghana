import { pdfMoney, type PdfCompany } from "@/features/invoices/pdf";
import { VGM_ENABLED } from "@/features/paperwork/constants";
import { PdfDocument, wrapText, type Rgb } from "@/lib/pdf/simple-pdf";

/**
 * Per-shipment report (PDF) from stored records only. The financial section is
 * included only when the caller passes `financials` (finance roles).
 */

export interface ShipmentReportData {
  reference: string;
  direction: string;
  loadType: string;
  status: string;
  client: string;
  commodity: string;
  bookingReference: string | null;
  shippingLine: string | null;
  billOfLading: string | null;
  vessel: string | null;
  portOfLoading: string | null;
  portOfDischarge: string | null;
  etd: string | null;
  eta: string | null;
  ata: string | null;
  owner: string | null;
  openedAt: string;
  completedAt: string | null;
  containers: { number: string; sizeType: string; seal: string | null; lastEvent: string | null; vgm: string | null }[];
  milestones: { name: string; status: string; completedAt: string | null }[];
  customs: { declaration: string | null; status: string | null; releasedOn: string | null; stage: string | null };
  paperwork: { label: string; date: string | null }[];
  parties: { role: string; name: string }[];
  financials?: {
    revenue: number;
    cost: number;
    margin: number;
    marginPct: number | null;
    invoiced: number;
    outstanding: number;
    disbursementsPaid: number;
    disbursementsInvoiced: number;
    expenses: { number: string; date: string; category: string; description: string; amountBase: number }[];
    invoices: { number: string; date: string | null; currency: string; total: number; balance: number; status: string }[];
  };
  generatedBy: string;
  generatedAt: Date;
}

export const NAVY: Rgb = [0.06, 0.12, 0.24];
export const GREY: Rgb = [0.38, 0.4, 0.45];
const LIGHT: Rgb = [0.95, 0.96, 0.97];
const GREEN: Rgb = [0.09, 0.45, 0.27];
const RED: Rgb = [0.7, 0.15, 0.15];
export const M = 48;
const W = 595.28;
const H = 841.89;
export const RIGHT = W - M;
const BOTTOM = H - 56;

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
export const reportDate = (d: string | null | undefined) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "-");
export const reportDateTime = (d: string | Date | null | undefined) => (d ? dtFmt.format(typeof d === "string" ? new Date(d) : d) : "-");

export function shipmentReportFileName(reference: string): string {
  return `${reference.replace(/[^A-Za-z0-9_-]/g, "-") || "shipment"}-report.pdf`;
}

/** Page writer shared by the shipment PDFs (headings, facts, tables, footers). */
export class Writer {
  y = M;
  constructor(
    readonly doc: PdfDocument,
    readonly footer: string,
  ) {}

  ensure(height: number) {
    if (this.y + height > BOTTOM) {
      this.doc.addPage();
      this.y = M;
    }
  }

  heading(title: string) {
    this.ensure(40);
    this.y += 10;
    this.doc.text(M, this.y, title.toUpperCase(), { font: "bold", size: 10, color: NAVY });
    this.y += 14;
    this.doc.line(M, this.y, RIGHT, this.y, 0.8, NAVY);
    this.y += 8;
  }

  /** Two columns of label / value pairs. */
  facts(pairs: [string, string][]) {
    const colW = (RIGHT - M) / 2;
    for (let i = 0; i < pairs.length; i += 2) {
      this.ensure(16);
      for (let j = 0; j < 2; j++) {
        const pair = pairs[i + j];
        if (!pair) continue;
        const x = M + j * colW;
        this.doc.text(x, this.y, pair[0], { size: 8, color: GREY });
        this.doc.text(x + 100, this.y, wrapText(pair[1], colW - 108, 9)[0] ?? "-", { size: 9 });
      }
      this.y += 14;
    }
  }

  /** Simple table: columns with x offsets and optional right alignment. */
  table(columns: { title: string; x: number; right?: boolean; width: number }[], rows: string[][], tone?: (row: number) => Rgb | undefined) {
    this.ensure(30);
    this.doc.rect(M, this.y - 4, RIGHT - M, 16, LIGHT);
    for (const c of columns) this.doc.text(c.right ? c.x + c.width : c.x, this.y, c.title, { size: 8, font: "bold", color: GREY, align: c.right ? "right" : "left" });
    this.y += 16;
    rows.forEach((r, ri) => {
      this.ensure(14);
      columns.forEach((c, ci) => {
        const value = wrapText(r[ci] ?? "", c.width, 8.5)[0] ?? "";
        this.doc.text(c.right ? c.x + c.width : c.x, this.y, value, { size: 8.5, align: c.right ? "right" : "left", color: tone?.(ri) });
      });
      this.y += 13;
    });
    if (rows.length === 0) {
      this.doc.text(M, this.y, "None recorded.", { size: 8.5, color: GREY });
      this.y += 13;
    }
  }

  paragraph(text: string, size = 8.5, color: Rgb = GREY) {
    for (const l of wrapText(text, RIGHT - M, size)) {
      this.ensure(12);
      this.doc.text(M, this.y, l, { size, color });
      this.y += 12;
    }
  }

  finish() {
    for (let i = 0; i < this.doc.pageCount; i++) {
      this.doc.goToPage(i);
      this.doc.line(M, H - 40, RIGHT, H - 40);
      this.doc.text(M, H - 28, this.footer, { size: 7.5, color: GREY });
      this.doc.text(RIGHT, H - 28, `Page ${i + 1} of ${this.doc.pageCount}`, { size: 7.5, color: GREY, align: "right" });
    }
  }
}

export function renderShipmentReportPdf(data: ShipmentReportData, company: PdfCompany): Uint8Array {
  const doc = new PdfDocument(`Shipment report ${data.reference}`);
  const w = new Writer(doc, `${company.legal_name || company.name} · ${data.reference} · generated ${reportDateTime(data.generatedAt)} by ${data.generatedBy}`);
  if (data.status === "Cancelled") doc.watermark("CANCELLED", 84, [0.97, 0.9, 0.9]);

  doc.text(M, w.y, company.legal_name || company.name, { font: "bold", size: 14, color: NAVY });
  doc.text(RIGHT, w.y, "SHIPMENT REPORT", { font: "bold", size: 16, color: NAVY, align: "right" });
  w.y += 24;
  doc.text(M, w.y, `${data.reference} · ${data.direction} · ${data.loadType}`, { font: "bold", size: 11 });
  doc.text(RIGHT, w.y, `Status: ${data.status}`, { font: "bold", size: 10, align: "right" });
  w.y += 14;
  doc.text(M, w.y, `${data.client} · ${data.commodity}`, { size: 9.5, color: GREY });
  w.y += 8;

  w.heading("Booking, vessel and dates");
  w.facts([
    ["Booking reference", data.bookingReference ?? "-"],
    ["Shipping line", data.shippingLine ?? "-"],
    ["Bill of lading", data.billOfLading ?? "-"],
    ["Vessel / voyage", data.vessel ?? "-"],
    ["Port of loading", data.portOfLoading ?? "-"],
    ["Port of discharge", data.portOfDischarge ?? "-"],
    ["ETD", reportDate(data.etd)],
    ["ETA", reportDate(data.eta)],
    ["Actual arrival", reportDate(data.ata)],
    ["Case owner", data.owner ?? "-"],
    ["Case opened", reportDateTime(data.openedAt)],
    ["Completed", data.completedAt ? reportDateTime(data.completedAt) : "-"],
  ]);

  w.heading(`Containers (${data.containers.length})`);
  w.table(
    VGM_ENABLED
      ? [
          { title: "Container", x: M, width: 90 },
          { title: "Size", x: M + 95, width: 45 },
          { title: "Seal", x: M + 145, width: 80 },
          { title: "Last movement", x: M + 230, width: 140 },
          { title: "VGM", x: M + 375, width: RIGHT - M - 375 },
        ]
      : [
          { title: "Container", x: M, width: 110 },
          { title: "Size", x: M + 115, width: 50 },
          { title: "Seal", x: M + 170, width: 110 },
          { title: "Last movement", x: M + 285, width: RIGHT - M - 285 },
        ],
    data.containers.map((c) => [c.number, c.sizeType, c.seal ?? "-", c.lastEvent ?? "-", ...(VGM_ENABLED ? [c.vgm ?? "-"] : [])]),
  );

  w.heading("Customs, port and paperwork");
  w.facts([
    ["ICUMS declaration", data.customs.declaration ?? "-"],
    ["Declaration status", data.customs.status ?? "-"],
    ["Customs released", reportDate(data.customs.releasedOn)],
    ["Release stage", data.customs.stage ?? "-"],
    ...data.paperwork.map((p) => [p.label, reportDate(p.date)] as [string, string]),
  ]);

  const done = data.milestones.filter((m) => m.status === "Completed").length;
  const applicable = data.milestones.filter((m) => m.status !== "Not applicable").length;
  w.heading(`Milestones (${done}/${applicable} completed)`);
  w.table(
    [
      { title: "Milestone", x: M, width: 260 },
      { title: "Status", x: M + 270, width: 100 },
      { title: "Completed", x: M + 375, width: RIGHT - M - 375 },
    ],
    data.milestones.map((m) => [m.name, m.status, m.completedAt ? reportDateTime(m.completedAt) : "-"]),
  );

  if (data.parties.length > 0) {
    w.heading("Stakeholders");
    w.table(
      [
        { title: "Role", x: M, width: 140 },
        { title: "Name", x: M + 150, width: RIGHT - M - 150 },
      ],
      data.parties.map((p) => [p.role, p.name]),
    );
  }

  const f = data.financials;
  if (f) {
    w.heading("Financial summary (GHS, at recorded rates)");
    const marginColor = f.margin < 0 ? RED : GREEN;
    w.ensure(60);
    const boxes: [string, string, Rgb | undefined][] = [
      ["Revenue (services)", pdfMoney(f.revenue, "GHS"), undefined],
      ["Shipment costs", pdfMoney(f.cost, "GHS"), undefined],
      ["Margin", `${pdfMoney(f.margin, "GHS")}${f.marginPct !== null ? ` (${f.marginPct}%)` : ""}`, marginColor],
    ];
    const bw = (RIGHT - M - 16) / 3;
    boxes.forEach(([label, value, color], i) => {
      const x = M + i * (bw + 8);
      doc.rect(x, w.y, bw, 40, LIGHT);
      doc.text(x + 8, w.y + 7, label, { size: 8, color: GREY });
      doc.text(x + 8, w.y + 20, value, { size: 11, font: "bold", color: color ?? NAVY });
    });
    w.y += 50;
    w.facts([
      ["Invoiced (incl. tax)", pdfMoney(f.invoiced, "GHS")],
      ["Outstanding", pdfMoney(f.outstanding, "GHS")],
      ["Disbursements paid", pdfMoney(f.disbursementsPaid, "GHS")],
      ["Disbursements invoiced", pdfMoney(f.disbursementsInvoiced, "GHS")],
    ]);
    w.y += 4;
    w.table(
      [
        { title: "Invoice", x: M, width: 110 },
        { title: "Issued", x: M + 115, width: 80 },
        { title: "Status", x: M + 200, width: 90 },
        { title: "Total", x: M + 295, width: 100, right: true },
        { title: "Balance", x: M + 400, width: RIGHT - M - 400, right: true },
      ],
      f.invoices.map((i) => [i.number, reportDate(i.date), i.status, pdfMoney(i.total, i.currency), pdfMoney(i.balance, i.currency)]),
    );
    w.y += 6;
    w.table(
      [
        { title: "Expense", x: M, width: 80 },
        { title: "Date", x: M + 85, width: 70 },
        { title: "Category", x: M + 160, width: 110 },
        { title: "Description", x: M + 275, width: 140 },
        { title: "GHS", x: M + 420, width: RIGHT - M - 420, right: true },
      ],
      f.expenses.map((e) => [e.number, reportDate(e.date), e.category, e.description, pdfMoney(e.amountBase, "GHS")]),
    );
    w.paragraph("Revenue counts issued invoices (services only, excluding tax). Costs exclude disbursements paid on behalf of the client, which are recovered from the client and never counted as revenue or cost.");
  }

  w.finish();
  return doc.toBytes();
}
