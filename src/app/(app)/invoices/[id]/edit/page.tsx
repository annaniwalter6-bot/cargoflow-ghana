import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye, Lock } from "lucide-react";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InvoiceTotals, currencyOf, money, summariseTaxes, taxComponentLabel } from "@/features/invoices/components/invoice-document";
import { AddLineForm, DeleteLineButton, InvoiceHeaderForm, InvoiceLineForm } from "@/features/invoices/components/invoice-forms";
import { invoiceDisplayNumber, invoiceStatusLabel, isEditable, type ItemType } from "@/features/invoices/constants";
import { loadInvoice, shipmentOptions, taxCodeOptions } from "@/features/invoices/queries";
import { clientOptions } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit invoice" };

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Up to 3 decimals without trailing zeros, for the quantity input. */
const qtyString = (q: number) => String(Number(Number(q).toFixed(3)));

export default async function EditInvoicePage({ params }: Props) {
  const guard = await checkPermission("invoices.draft");
  if (!guard.allowed) return <AccessDenied title="Edit invoice" />;
  const { ctx } = guard;
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const db = await createClient();
  const bundle = await loadInvoice(db, ctx.company.id, id);
  if (!bundle) notFound();
  const { invoice, lines, taxes } = bundle;
  const title = invoiceDisplayNumber(invoice);

  // Issued (and submitted/approved) invoices are immutable; the database refuses edits too.
  if (!isEditable(invoice.status)) {
    return (
      <div className="max-w-3xl space-y-6">
        <PageHeader eyebrow="Invoice" title={title} />
        <div role="alert" className="flex items-start gap-3 rounded-lg border bg-card p-4 text-sm shadow-surface" data-testid="invoice-locked">
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-2">
            <p>
              This invoice is <strong>{invoiceStatusLabel(invoice.status).toLowerCase()}</strong>. Only draft invoices can be edited.
            </p>
            <Button asChild variant="outline" className="h-8">
              <Link href={`/invoices/${invoice.id}`}>Back to invoice</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const currency = currencyOf(invoice.currency);
  const lineTaxIds = lines.map((l) => l.tax_code_id);
  const [clients, shipments, taxCodes] = await Promise.all([
    clientOptions(db, ctx.company.id, invoice.client_id),
    shipmentOptions(db, ctx.company.id, invoice.shipment_id),
    taxCodeOptions(db, ctx.company.id),
  ]);
  // Keep a deactivated tax code selectable on lines that already use it.
  for (const tid of lineTaxIds) {
    const code = tid ? bundle.taxCodes[tid] : undefined;
    if (tid && code && !taxCodes.some((t) => t.value === tid)) {
      taxCodes.push({ value: tid, label: `${code.name} (${code.code}, inactive)` });
    }
  }
  const standard = taxCodes.find((t) => t.label.endsWith("(STD)"));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Edit draft invoice"
        title={title}
        description={invoice.clients?.name}
        actions={
          <>
            <Button asChild variant="outline" className="h-9">
              <Link href={`/invoices/${invoice.id}/preview`}>
                <Eye className="size-4" aria-hidden="true" />
                Preview
              </Link>
            </Button>
            <Button asChild variant="ghost" className="h-9">
              <Link href={`/invoices/${invoice.id}`}>Done</Link>
            </Button>
          </>
        }
      />
      {invoice.rejection_reason && (
        <p className="rounded-md border border-warning/20 bg-warning-soft px-3 py-2 text-sm text-warning">
          <strong className="font-semibold">Returned by the approver:</strong> {invoice.rejection_reason}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <Card className="shadow-surface">
            <CardHeader>
              <CardTitle className="text-sm">Invoice details</CardTitle>
            </CardHeader>
            <CardContent>
              <InvoiceHeaderForm
                invoice={{
                  id: invoice.id,
                  clientId: invoice.client_id,
                  shipmentId: invoice.shipment_id ?? "",
                  currency: invoice.currency,
                  dueDate: invoice.due_date ?? "",
                  notes: invoice.notes ?? "",
                }}
                clients={clients}
                shipments={shipments}
              />
            </CardContent>
          </Card>

          <Card className="shadow-surface">
            <CardHeader>
              <CardTitle className="text-sm">Line items</CardTitle>
              <CardDescription>
                Each line is saved on its own. Amounts, VAT, NHIL, GETFund and totals are calculated by the system.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {lines.length === 0 && (
                <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                  No lines yet. Add the first line below.
                </p>
              )}
              <ol className="space-y-3">
                {lines.map((l, i) => {
                  const parts = summariseTaxes(taxes.filter((t) => t.item_id === l.id));
                  return (
                    <li key={l.id} className="rounded-lg border bg-card p-3 sm:p-4">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">Line {i + 1}</span>
                        <DeleteLineButton invoiceId={invoice.id} lineId={l.id} index={i + 1} />
                      </div>
                      <InvoiceLineForm
                        invoiceId={invoice.id}
                        index={i + 1}
                        taxCodes={taxCodes}
                        line={{
                          id: l.id,
                          itemType: l.item_type as ItemType,
                          description: l.description,
                          quantity: qtyString(l.quantity),
                          unitPrice: Number(l.unit_price).toFixed(2),
                          taxCodeId: l.tax_code_id ?? "",
                        }}
                        summary={
                          <span data-testid="line-summary">
                            Amount <span className="tabular font-medium text-foreground">{money(l.amount, currency)}</span>
                            {" · "}Tax <span className="tabular font-medium text-foreground">{money(l.tax_amount, currency)}</span>
                            {parts.length > 0 && <> ({parts.map((p) => taxComponentLabel(p.component, p.rate)).join(", ")})</>}
                          </span>
                        }
                      />
                    </li>
                  );
                })}
              </ol>
              <div className="rounded-lg border border-dashed p-3 sm:p-4">
                <h3 className="mb-3 text-xs font-semibold text-muted-foreground">Add a line</h3>
                <AddLineForm invoiceId={invoice.id} taxCodes={taxCodes} defaultTaxCodeId={standard?.value ?? ""} />
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="shadow-surface lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle className="text-sm">Totals</CardTitle>
            <CardDescription>Calculated by the system from the saved lines.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <InvoiceTotals invoice={invoice} taxes={taxes} currency={currency} showPayments={false} />
            <Button asChild variant="outline" className="h-9 w-full">
              <Link href={`/invoices/${invoice.id}/preview`}>
                <Eye className="size-4" aria-hidden="true" />
                Preview invoice
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
