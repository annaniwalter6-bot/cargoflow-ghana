import { PdfDocument, wrapText, type Rgb } from "@/lib/pdf/simple-pdf";

import { ITEM_TYPE_SHORT, TAX_COMPONENT_LABELS, invoiceStatusLabel, moneyString, type ItemType, type TaxComponent } from "./constants";
import type { InvoiceBundle } from "./queries";

/**
 * Renders an invoice as a PDF from the stored invoice only: number, dates,
 * line amounts, tax rows and totals are the database's values. Nothing is
 * recalculated here (tax rows are only grouped by component and rate).
 */

export type PdfCompany = {
  name: string;
  legal_name?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  tin?: string | null;
};

const NAVY: Rgb = [0.06, 0.12, 0.24];
const GREY: Rgb = [0.38, 0.4, 0.45];
const LIGHT: Rgb = [0.95, 0.96, 0.97];
const M = 48; // page margin
const RIGHT = 595.28 - M;
const BOTTOM = 790;

const amountFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const rateFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

/** "GHS 1,500.00" — currency code (the cedi sign is not available in the standard PDF fonts). */
export function pdfMoney(value: number | string | null | undefined, currency: string): string {
  const s = moneyString(value);
  const negative = s.startsWith("-");
  const formatted = amountFmt.format(Math.abs(Number(s)));
  return `${negative ? "-" : ""}${currency} ${formatted}`;
}

const pdfDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : null);

/** Sums the database's tax rows per component and rate, in minor units (no rounding drift). */
function taxSummary(taxes: InvoiceBundle["taxes"]) {
  const map = new Map<string, { component: string; rate: number; minor: bigint }>();
  for (const t of taxes) {
    const key = `${t.component}|${t.rate}`;
    const minor = BigInt(moneyString(t.amount).replace(".", ""));
    const prev = map.get(key);
    map.set(key, { component: t.component, rate: Number(t.rate), minor: (prev?.minor ?? 0n) + minor });
  }
  const order = ["vat", "nhil", "getfund"];
  return [...map.values()]
    .filter((t) => t.minor !== 0n || t.rate !== 0)
    .sort((a, b) => order.indexOf(a.component) - order.indexOf(b.component) || b.rate - a.rate)
    .map((t) => ({
      label: `${TAX_COMPONENT_LABELS[t.component as TaxComponent] ?? t.component.toUpperCase()} (${rateFmt.format(t.rate)}%)`,
      amount: (Number(t.minor) / 100).toFixed(2),
    }));
}

export function invoicePdfFileName(bundle: InvoiceBundle): string {
  const number = bundle.invoice.invoice_number ?? `DRAFT-${bundle.invoice.id.slice(0, 8).toUpperCase()}`;
  return `${number.replace(/[^A-Za-z0-9_-]/g, "-")}.pdf`;
}

export function renderInvoicePdf(bundle: InvoiceBundle, company: PdfCompany): Uint8Array {
  const { invoice, lines, taxes, taxCodes } = bundle;
  const issued = Boolean(invoice.invoice_number);
  const cur = invoice.currency;
  const title = issued ? "TAX INVOICE" : "DRAFT INVOICE";
  const doc = new PdfDocument(`${title} ${invoice.invoice_number ?? ""}`.trim());
  if (!issued) doc.watermark("DRAFT");

  // ---- Header -------------------------------------------------------------
  let y = M;
  doc.text(M, y, company.legal_name || company.name, { font: "bold", size: 15, color: NAVY });
  let ly = y + 20;
  for (const line of [company.address, [company.phone, company.email].filter(Boolean).join("  |  "), company.tin ? `TIN: ${company.tin}` : null]) {
    if (!line) continue;
    for (const l of wrapText(line, 250, 9)) {
      doc.text(M, ly, l, { size: 9, color: GREY });
      ly += 12;
    }
  }
  doc.text(RIGHT, y, title, { font: "bold", size: 18, color: NAVY, align: "right" });
  let ry = y + 26;
  const meta: [string, string][] = [
    ["Invoice no.", invoice.invoice_number ?? "Assigned on issue"],
    ["Issue date", pdfDate(invoice.issue_date) ?? "On issue"],
    ["Due date", pdfDate(invoice.due_date) ?? "Per credit terms"],
    ["Status", invoiceStatusLabel(invoice.status)],
  ];
  for (const [label, value] of meta) {
    doc.text(RIGHT - 120, ry, label, { size: 9, color: GREY, align: "right" });
    doc.text(RIGHT, ry, value, { size: 9, font: "bold", align: "right" });
    ry += 13;
  }
  y = Math.max(ly, ry) + 12;
  doc.line(M, y, RIGHT, y);
  y += 14;

  // ---- Parties --------------------------------------------------------------
  const client = invoice.clients;
  doc.text(M, y, "BILL TO", { size: 8, font: "bold", color: GREY });
  doc.text(RIGHT, y, "SHIPMENT", { size: 8, font: "bold", color: GREY, align: "right" });
  let by = y + 13;
  doc.text(M, by, client?.name ?? "", { size: 10, font: "bold" });
  by += 14;
  for (const line of [client?.address, [client?.phone, client?.email].filter(Boolean).join("  |  "), client?.tin ? `TIN: ${client.tin}` : null]) {
    if (!line) continue;
    for (const l of wrapText(line, 260, 9)) {
      doc.text(M, by, l, { size: 9, color: GREY });
      by += 12;
    }
  }
  let sy = y + 13;
  doc.text(RIGHT, sy, invoice.shipments?.reference ?? "-", { size: 10, font: "bold", align: "right" });
  sy += 14;
  if (invoice.shipments?.commodity) {
    doc.text(RIGHT, sy, invoice.shipments.commodity, { size: 9, color: GREY, align: "right" });
    sy += 12;
  }
  doc.text(RIGHT, sy, `Currency: ${cur}`, { size: 9, color: GREY, align: "right" });
  sy += 12;
  y = Math.max(by, sy) + 14;

  // ---- Lines ----------------------------------------------------------------
  const COL = { desc: M + 6, type: 262, qty: 352, price: 430, tax: 492, amount: RIGHT - 6 };
  const tableHeader = () => {
    doc.rect(M, y, RIGHT - M, 18, LIGHT);
    const o = { size: 8, font: "bold" as const, color: GREY };
    doc.text(COL.desc, y + 5, "DESCRIPTION", o);
    doc.text(COL.type, y + 5, "TYPE", o);
    doc.text(COL.qty, y + 5, "QTY", { ...o, align: "right" });
    doc.text(COL.price, y + 5, "UNIT PRICE", { ...o, align: "right" });
    doc.text(COL.tax, y + 5, "TAX", { ...o, align: "right" });
    doc.text(COL.amount, y + 5, "AMOUNT", { ...o, align: "right" });
    y += 24;
  };
  const ensure = (height: number) => {
    if (y + height <= BOTTOM) return;
    doc.addPage();
    if (!issued) doc.watermark("DRAFT"); // behind the content on every page
    y = M;
    tableHeader();
  };

  tableHeader();
  if (lines.length === 0) {
    doc.text(M + 6, y, "No lines.", { size: 9, color: GREY });
    y += 16;
  }
  for (const l of lines) {
    const code = l.tax_code_id ? taxCodes[l.tax_code_id] : undefined;
    const desc = wrapText(l.description, COL.type - COL.desc - 10, 9);
    const sub = code ? code.name : "No tax";
    const height = desc.length * 12 + 14;
    ensure(height);
    desc.forEach((d, i) => doc.text(COL.desc, y + i * 12, d, { size: 9 }));
    doc.text(COL.desc, y + desc.length * 12, sub, { size: 7.5, color: GREY });
    doc.text(COL.type, y, ITEM_TYPE_SHORT[l.item_type as ItemType] ?? l.item_type, { size: 9, color: GREY });
    doc.text(COL.qty, y, qtyFmt.format(Number(l.quantity)), { size: 9, align: "right" });
    doc.text(COL.price, y, amountFmt.format(Number(l.unit_price)), { size: 9, align: "right" });
    doc.text(COL.tax, y, amountFmt.format(Number(l.tax_amount)), { size: 9, align: "right" });
    doc.text(COL.amount, y, amountFmt.format(Number(l.amount ?? 0)), { size: 9, align: "right" });
    y += height;
    doc.line(M, y - 5, RIGHT, y - 5, 0.4, [0.88, 0.89, 0.9]);
  }

  // ---- Totals ---------------------------------------------------------------
  const rows: { label: string; value: string; strong?: boolean }[] = [
    { label: "Services subtotal", value: pdfMoney(invoice.subtotal_services, cur) },
    { label: "Disbursements (no tax)", value: pdfMoney(invoice.subtotal_disbursements, cur) },
    ...taxSummary(taxes).map((t) => ({ label: t.label, value: pdfMoney(t.amount, cur) })),
    { label: "Total tax", value: pdfMoney(invoice.tax_total, cur) },
    { label: "Grand total", value: pdfMoney(invoice.total, cur), strong: true },
  ];
  if (issued) {
    rows.push({ label: "Amount paid", value: pdfMoney(invoice.amount_paid, cur) });
    rows.push({ label: "Balance due", value: pdfMoney(invoice.balance_due, cur), strong: true });
  }
  ensure(rows.length * 15 + 20);
  y += 6;
  for (const r of rows) {
    if (r.strong) {
      doc.line(330, y - 3, RIGHT, y - 3, 0.6, [0.6, 0.62, 0.66]);
      y += 2;
    }
    doc.text(336, y, r.label, { size: 9, color: r.strong ? NAVY : GREY, font: r.strong ? "bold" : "regular" });
    doc.text(COL.amount, y, r.value, { size: r.strong ? 10 : 9, font: r.strong ? "bold" : "regular", align: "right" });
    y += r.strong ? 17 : 14;
  }

  // ---- Notes ----------------------------------------------------------------
  const notes = [
    ...(invoice.notes ? wrapText(invoice.notes, RIGHT - M, 9).map((t) => ({ t, size: 9, c: [0.2, 0.2, 0.2] as Rgb })) : []),
    { t: "Disbursements are amounts paid on the client's behalf and recovered at cost; they carry no VAT or levies.", size: 7.5, c: GREY },
    ...(issued ? [] : [{ t: "This is a draft for review only. It is not a valid tax invoice until it is issued.", size: 7.5, c: GREY }]),
  ];
  ensure(notes.length * 12 + 30);
  y += 14;
  if (invoice.notes) {
    doc.text(M, y, "NOTES", { size: 8, font: "bold", color: GREY });
    y += 12;
  }
  for (const n of notes) {
    doc.text(M, y, n.t, { size: n.size, color: n.c });
    y += 12;
  }

  // ---- Footer on every page ----------------------------------------------------
  const pages = doc.pageCount;
  for (let i = 0; i < pages; i++) {
    doc.goToPage(i);
    doc.line(M, 806, RIGHT, 806);
    doc.text(M, 812, `${company.legal_name || company.name}  -  ${invoice.invoice_number ?? "Draft invoice"}`, { size: 7.5, color: GREY });
    doc.text(RIGHT, 812, `Page ${i + 1} of ${pages}`, { size: 7.5, color: GREY, align: "right" });
  }
  return doc.toBytes();
}
