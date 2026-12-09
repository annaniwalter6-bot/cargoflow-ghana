import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, ListOrdered, Wallet } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayGh } from "@/features/dashboard/metrics";
import { InvoiceLinesTable, InvoiceTotals, currencyOf, money } from "@/features/invoices/components/invoice-document";
import { paymentMethodLabel } from "@/features/payments/constants";
import { portalPaymentStatus } from "@/features/portal/invoice-filters";
import { loadPortalInvoice } from "@/features/portal/invoices";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoice" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dFmt.format(new Date(`${d}T00:00:00Z`)) : "—");

/**
 * One of the client's issued invoices. Anything else (drafts, invoices awaiting
 * approval, other clients' invoices) is "not found": the database function
 * returns nothing for it.
 */
export default async function PortalInvoicePage({ params }: Props) {
  await requireClient();
  const { id } = await params;
  const db = await createClient();
  const detail = await loadPortalInvoice(db, id);
  if (!detail) notFound();
  const { bundle, payments } = detail;
  const { invoice, lines, taxes, taxCodes } = bundle;
  const currency = currencyOf(invoice.currency);
  const st = portalPaymentStatus(invoice, todayGh());

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" className="h-8 px-2">
        <Link href="/portal/invoices">
          <ArrowLeft className="size-4" aria-hidden="true" />
          All invoices
        </Link>
      </Button>
      <PageHeader
        eyebrow="Invoice"
        title={invoice.invoice_number ?? ""}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge tone={st.tone} label={st.label} data-testid="portal-invoice-status" />
            {invoice.shipments && <span className="tabular">Shipment {invoice.shipments.reference}</span>}
          </span>
        }
        actions={
          <Button asChild className="h-9">
            <a href={`/api/portal/invoices/${invoice.id}/pdf`} download>
              <Download className="size-4" aria-hidden="true" />
              Download PDF
            </a>
          </Button>
        }
      />

      <Card className="shadow-surface">
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Billed to</dt>
              <dd className="font-medium">{invoice.clients?.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Issue date</dt>
              <dd className="tabular">{fmt(invoice.issue_date)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Due date</dt>
              <dd className={st.label === "Overdue" ? "tabular font-medium text-danger" : "tabular"}>{fmt(invoice.due_date)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Outstanding</dt>
              <dd className="tabular text-base font-semibold" data-testid="portal-detail-balance">
                {invoice.status === "voided" ? "— (voided)" : money(invoice.balance_due, currency)}
              </dd>
            </div>
            {invoice.notes && (
              <div className="sm:col-span-2 lg:col-span-4">
                <dt className="text-xs text-muted-foreground">Notes</dt>
                <dd className="whitespace-pre-line">{invoice.notes}</dd>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ListOrdered className="size-4 text-primary" aria-hidden="true" />
            Charges
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <InvoiceLinesTable lines={lines} taxes={taxes} taxCodes={taxCodes} currency={currency} />
          <div className="ml-auto w-full max-w-sm">
            <InvoiceTotals invoice={invoice} taxes={taxes} currency={currency} />
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Wallet className="size-4 text-primary" aria-hidden="true" />
            Payments received
          </CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded against this invoice yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[30rem] text-sm" aria-label="Payments received for this invoice">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Receipt</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Date</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Method</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Amount</th>
                    <th scope="col" className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p, i) => (
                    <tr key={`${p.receipt_number}-${i}`} className="border-b last:border-0" data-testid="portal-invoice-payment">
                      <td className="tabular py-2 pr-3">
                        {p.receipt_number}
                        {p.reference && <span className="block text-xs text-muted-foreground">{p.reference}</span>}
                      </td>
                      <td className="tabular py-2 pr-3 whitespace-nowrap">{fmt(p.received_on)}</td>
                      <td className="py-2 pr-3">{paymentMethodLabel(p.method)}</td>
                      <td className={`tabular py-2 pr-3 text-right font-medium ${p.reversed ? "text-muted-foreground line-through" : ""}`}>{money(p.amount, currency)}</td>
                      <td className="py-2">
                        <StatusBadge tone={p.reversed ? "neutral" : "success"} label={p.reversed ? "Reversed" : "Received"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
