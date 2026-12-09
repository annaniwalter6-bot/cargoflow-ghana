import { pdfMoney, type PdfCompany } from "@/features/invoices/pdf";
import { PdfDocument, wrapText, type Rgb } from "@/lib/pdf/simple-pdf";

import { paymentMethodLabel } from "./constants";
import type { PaymentBundle } from "./queries";

/**
 * Payment receipt PDF from the stored payment only: receipt number, rate and
 * allocations are the database's values; "applied" and "client credit" are the
 * sum of the stored allocations and the remainder (shown on the payment page too).
 */

const NAVY: Rgb = [0.06, 0.12, 0.24];
const GREY: Rgb = [0.38, 0.4, 0.45];
const LIGHT: Rgb = [0.95, 0.96, 0.97];
const M = 48;
const RIGHT = 595.28 - M;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const pdfDate = (d: string) => dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));

export function receiptFileName(bundle: PaymentBundle): string {
  return `${bundle.payment.receipt_number.replace(/[^A-Za-z0-9_-]/g, "-") || "receipt"}.pdf`;
}

export function renderReceiptPdf(bundle: PaymentBundle, company: PdfCompany): Uint8Array {
  const { payment, allocations, allocated, unallocated } = bundle;
  const reversed = payment.status === "reversed";
  const cur = payment.currency;
  const doc = new PdfDocument(`Receipt ${payment.receipt_number}`);
  if (reversed) doc.watermark("REVERSED", 84, [0.97, 0.9, 0.9]);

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
  doc.text(RIGHT, y, "PAYMENT RECEIPT", { font: "bold", size: 18, color: NAVY, align: "right" });
  let ry = y + 26;
  const meta: [string, string][] = [
    ["Receipt no.", payment.receipt_number],
    ["Date received", pdfDate(payment.received_on)],
    ["Method", paymentMethodLabel(payment.method)],
    ["Reference", payment.reference ?? "-"],
    ["Status", reversed ? "Reversed" : "Recorded"],
  ];
  for (const [label, value] of meta) {
    doc.text(RIGHT - 130, ry, label, { size: 9, color: GREY, align: "right" });
    doc.text(RIGHT, ry, value, { size: 9, font: "bold", align: "right" });
    ry += 13;
  }
  y = Math.max(ly, ry) + 12;
  doc.line(M, y, RIGHT, y);
  y += 14;

  const client = payment.clients;
  doc.text(M, y, "RECEIVED FROM", { size: 8, font: "bold", color: GREY });
  y += 13;
  doc.text(M, y, client?.name ?? "", { size: 11, font: "bold" });
  y += 15;
  for (const line of [client?.address, client?.tin ? `TIN: ${client.tin}` : null]) {
    if (!line) continue;
    for (const l of wrapText(line, 300, 9)) {
      doc.text(M, y, l, { size: 9, color: GREY });
      y += 12;
    }
  }
  y += 8;

  // Amount box
  doc.rect(M, y, RIGHT - M, 40, LIGHT);
  doc.text(M + 12, y + 9, "Amount received", { size: 9, color: GREY });
  doc.text(M + 12, y + 21, payment.currency === "GHS" ? "" : `Rate: ${Number(payment.exchange_rate ?? 1)} GHS per ${cur}`, { size: 8, color: GREY });
  doc.text(RIGHT - 12, y + 11, pdfMoney(payment.amount, cur), { size: 16, font: "bold", color: NAVY, align: "right" });
  y += 56;

  // Allocations
  doc.text(M, y, "APPLIED TO", { size: 8, font: "bold", color: GREY });
  y += 14;
  const active = allocations.filter((a) => !a.reversed_at || reversed);
  if (active.length === 0) {
    doc.text(M, y, "Not applied to any invoice; held as client credit.", { size: 9, color: GREY });
    y += 16;
  } else {
    doc.rect(M, y, RIGHT - M, 18, LIGHT);
    doc.text(M + 6, y + 5, "INVOICE", { size: 8, font: "bold", color: GREY });
    doc.text(RIGHT - 6, y + 5, "AMOUNT APPLIED", { size: 8, font: "bold", color: GREY, align: "right" });
    y += 24;
    for (const a of active) {
      if (y > 760) {
        doc.addPage();
        if (reversed) doc.watermark("REVERSED", 84, [0.97, 0.9, 0.9]);
        y = M;
      }
      doc.text(M + 6, y, a.invoices?.invoice_number ?? "-", { size: 9 });
      doc.text(RIGHT - 6, y, pdfMoney(a.amount, cur), { size: 9, align: "right" });
      y += 15;
      doc.line(M, y - 4, RIGHT, y - 4, 0.4, [0.88, 0.89, 0.9]);
    }
  }
  y += 6;
  const rows: [string, string, boolean][] = reversed
    ? [["Payment amount", pdfMoney(payment.amount, cur), true]]
    : [
        ["Applied to invoices", pdfMoney(allocated, cur), false],
        ["Held as client credit", pdfMoney(unallocated, cur), false],
        ["Total received", pdfMoney(payment.amount, cur), true],
      ];
  for (const [label, value, strong] of rows) {
    if (strong) doc.line(330, y - 3, RIGHT, y - 3, 0.6, [0.6, 0.62, 0.66]);
    doc.text(336, y + (strong ? 2 : 0), label, { size: 9, color: strong ? NAVY : GREY, font: strong ? "bold" : "regular" });
    doc.text(RIGHT - 6, y + (strong ? 2 : 0), value, { size: strong ? 10 : 9, font: strong ? "bold" : "regular", align: "right" });
    y += strong ? 18 : 14;
  }

  y += 10;
  if (payment.notes) {
    doc.text(M, y, "DESCRIPTION", { size: 8, font: "bold", color: GREY });
    y += 12;
    for (const l of wrapText(payment.notes, RIGHT - M, 9)) {
      doc.text(M, y, l, { size: 9 });
      y += 12;
    }
  }
  if (reversed) {
    y += 6;
    doc.text(M, y, `This payment was reversed${payment.reversal_reason ? `: ${payment.reversal_reason}` : "."}`.slice(0, 140), { size: 9, color: [0.7, 0.1, 0.1] });
    y += 12;
  }

  const pages = doc.pageCount;
  for (let i = 0; i < pages; i++) {
    doc.goToPage(i);
    doc.line(M, 806, RIGHT, 806);
    doc.text(M, 812, `${company.legal_name || company.name}  -  Receipt ${payment.receipt_number}`, { size: 7.5, color: GREY });
    doc.text(RIGHT, 812, `Page ${i + 1} of ${pages}`, { size: 7.5, color: GREY, align: "right" });
  }
  return doc.toBytes();
}
