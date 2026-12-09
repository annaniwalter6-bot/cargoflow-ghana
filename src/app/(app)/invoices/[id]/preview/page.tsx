import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Pencil } from "lucide-react";

import { AccessDenied } from "@/components/layout/access-denied";
import { Button } from "@/components/ui/button";
import { InvoiceLinesTable, InvoiceTotals, currencyOf } from "@/features/invoices/components/invoice-document";
import { PrintButton } from "@/features/invoices/components/print-button";
import { invoiceStatusLabel, isEditable } from "@/features/invoices/constants";
import { loadInvoice } from "@/features/invoices/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoice preview" };

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : null);

/**
 * Read-only rendering of the invoice as the client would receive it. Drafts are
 * clearly marked: they have no number and are not valid tax invoices until issued.
 * Staff-only (invoices.view); nothing here is exposed to the client portal.
 */
export default async function InvoicePreviewPage({ params }: Props) {
  const guard = await checkPermission("invoices.view");
  if (!guard.allowed) return <AccessDenied title="Invoice preview" />;
  const { ctx } = guard;
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const db = await createClient();
  const [bundle, { data: company }] = await Promise.all([
    loadInvoice(db, ctx.company.id, id),
    db.from("companies").select("name, legal_name, address, phone, email, tin").eq("id", ctx.company.id).maybeSingle(),
  ]);
  if (!bundle) notFound();
  const { invoice, lines, taxes, taxCodes } = bundle;
  const currency = currencyOf(invoice.currency);
  const draft = isEditable(invoice.status);
  const unissued = !invoice.invoice_number;
  const canEdit = draft && hasPermission(ctx.permissions, "invoices.draft");
  const client = invoice.clients;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost" className="h-9">
          <Link href={`/invoices/${invoice.id}`}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to invoice
          </Link>
        </Button>
        <div className="flex gap-2">
          {canEdit && (
            <Button asChild variant="outline" className="h-9">
              <Link href={`/invoices/${invoice.id}/edit`}>
                <Pencil className="size-4" aria-hidden="true" />
                Edit draft
              </Link>
            </Button>
          )}
          <Button asChild variant="outline" className="h-9">
            <a href={`/api/invoices/${invoice.id}/pdf`} download>
              <Download className="size-4" aria-hidden="true" />
              Download PDF
            </a>
          </Button>
          <PrintButton />
        </div>
      </div>

      {unissued && (
        <p role="note" className="rounded-md border border-warning/20 bg-warning-soft px-3 py-2 text-sm text-warning print:hidden" data-testid="preview-draft-note">
          Preview of an unissued invoice ({invoiceStatusLabel(invoice.status).toLowerCase()}). The invoice number and issue date are assigned when it is issued; tax is
          recalculated at the rates in force on the issue date if they have changed.
        </p>
      )}

      <article
        aria-label="Invoice preview"
        className="relative overflow-hidden rounded-lg border bg-white p-5 text-[0.8125rem] text-neutral-900 shadow-surface sm:p-10 print:border-0 print:p-0 print:shadow-none"
      >
        {unissued && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="-rotate-12 text-7xl font-bold tracking-widest text-neutral-900/[0.06] sm:text-9xl">DRAFT</span>
          </div>
        )}

        <header className="flex flex-col gap-6 border-b pb-6 sm:flex-row sm:justify-between">
          <div className="space-y-1">
            <p className="text-base font-semibold">{company?.legal_name || company?.name || ctx.company.name}</p>
            {company?.address && <p className="whitespace-pre-line text-neutral-600">{company.address}</p>}
            {(company?.phone || company?.email) && <p className="text-neutral-600">{[company?.phone, company?.email].filter(Boolean).join(" · ")}</p>}
            {company?.tin && <p className="text-neutral-600">TIN: {company.tin}</p>}
          </div>
          <div className="space-y-1 sm:text-right">
            <h1 className="text-xl font-semibold tracking-tight text-primary">{unissued ? "DRAFT INVOICE" : "TAX INVOICE"}</h1>
            <p className="tabular" data-testid="preview-number">
              {invoice.invoice_number ?? "Number assigned on issue"}
            </p>
            <p className="text-neutral-600">
              Issue date: <span className="tabular">{fmtDate(invoice.issue_date) ?? "on issue"}</span>
            </p>
            <p className="text-neutral-600">
              Due date: <span className="tabular">{fmtDate(invoice.due_date) ?? "per credit terms"}</span>
            </p>
          </div>
        </header>

        <section className="grid gap-6 border-b py-6 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Bill to</p>
            <p className="font-medium" data-testid="preview-client">{client?.name}</p>
            {client?.address && <p className="whitespace-pre-line text-neutral-600">{client.address}</p>}
            {(client?.phone || client?.email) && <p className="text-neutral-600">{[client?.phone, client?.email].filter(Boolean).join(" · ")}</p>}
            {client?.tin && <p className="text-neutral-600">TIN: {client.tin}</p>}
          </div>
          <div className="space-y-1 sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Shipment</p>
            <p className="tabular font-medium" data-testid="preview-shipment">{invoice.shipments?.reference ?? "—"}</p>
            {invoice.shipments?.commodity && <p className="text-neutral-600">{invoice.shipments.commodity}</p>}
            <p className="text-neutral-600">Currency: {invoice.currency}</p>
          </div>
        </section>

        <section className="py-6">
          {lines.length === 0 ? (
            <p className="py-6 text-center text-neutral-500">This invoice has no lines yet.</p>
          ) : (
            <InvoiceLinesTable lines={lines} taxes={taxes} taxCodes={taxCodes} currency={currency} />
          )}
        </section>

        <section className="flex flex-col gap-6 border-t pt-6 sm:flex-row sm:justify-between">
          <div className="max-w-sm space-y-1 text-neutral-600">
            {invoice.notes && (
              <>
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Notes</p>
                <p className="whitespace-pre-line">{invoice.notes}</p>
              </>
            )}
            <p className="pt-2 text-xs">Disbursements are amounts paid on your behalf and recovered at cost; they carry no VAT or levies.</p>
          </div>
          <div className="w-full sm:max-w-xs">
            <InvoiceTotals invoice={invoice} taxes={taxes} currency={currency} showPayments={!unissued} />
          </div>
        </section>
      </article>
    </div>
  );
}
