import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye, ListOrdered, Lock, Pencil, ReceiptText } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InvoiceLinesTable, InvoiceTotals, currencyOf } from "@/features/invoices/components/invoice-document";
import { invoiceDisplayNumber, invoiceStatusLabel, invoiceStatusTone, isEditable } from "@/features/invoices/constants";
import { loadInvoice } from "@/features/invoices/queries";
import { profileNames } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoice" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : null);

function Field({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm" data-testid={testId}>
        {children || <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

export default async function InvoicePage({ params, searchParams }: Props) {
  const guard = await checkPermission("invoices.view");
  if (!guard.allowed) return <AccessDenied title="Invoice" />;
  const { ctx } = guard;
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { created } = await searchParams;

  const db = await createClient();
  const bundle = await loadInvoice(db, ctx.company.id, id);
  if (!bundle) notFound();
  const { invoice, lines, taxes, taxCodes } = bundle;
  const currency = currencyOf(invoice.currency);
  const draft = isEditable(invoice.status);
  const canEdit = draft && hasPermission(ctx.permissions, "invoices.draft");
  const names = await profileNames(db, [invoice.drafted_by]);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Invoice"
        title={invoiceDisplayNumber(invoice)}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge tone={invoiceStatusTone(invoice.status)} label={invoiceStatusLabel(invoice.status)} data-testid="invoice-status" />
            <span>{invoice.clients?.name}</span>
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline" className="h-9">
              <Link href={`/invoices/${invoice.id}/preview`}>
                <Eye className="size-4" aria-hidden="true" />
                Preview
              </Link>
            </Button>
            {canEdit && (
              <Button asChild className="h-9">
                <Link href={`/invoices/${invoice.id}/edit`}>
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit draft
                </Link>
              </Button>
            )}
          </>
        }
      />

      {created && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          Draft invoice saved.
        </p>
      )}
      {draft && invoice.rejection_reason && (
        <p className="rounded-md border border-warning/20 bg-warning-soft px-3 py-2 text-sm text-warning">
          <strong className="font-semibold">Returned by the approver:</strong> {invoice.rejection_reason}
        </p>
      )}
      {!draft && (
        <p className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground" data-testid="invoice-locked">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          This invoice is {invoiceStatusLabel(invoice.status).toLowerCase()} and can no longer be edited.
        </p>
      )}

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ReceiptText className="size-4 text-primary" aria-hidden="true" />
            Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Client" testId="invoice-client">
              <Link href={`/clients/${invoice.client_id}`} className="text-primary hover:underline">
                {invoice.clients?.name}
                {invoice.clients?.client_code ? ` (${invoice.clients.client_code})` : ""}
              </Link>
            </Field>
            <Field label="Shipment" testId="invoice-shipment">
              {invoice.shipment_id && invoice.shipments ? (
                <Link href={`/shipments/${invoice.shipment_id}`} className="tabular text-primary hover:underline">
                  {invoice.shipments.reference}
                </Link>
              ) : null}
            </Field>
            <Field label="Currency">{invoice.currency}</Field>
            <Field label="Issue date">{fmtDate(invoice.issue_date) ?? (draft ? <span className="text-muted-foreground">Set when issued</span> : null)}</Field>
            <Field label="Due date">
              {fmtDate(invoice.due_date) ?? (draft ? <span className="text-muted-foreground">From credit terms when issued</span> : null)}
            </Field>
            <Field label="Drafted by">
              {invoice.drafted_by ? names.get(invoice.drafted_by) : null}
              <span className="block text-xs text-muted-foreground">{dtFmt.format(new Date(invoice.created_at))}</span>
            </Field>
            {invoice.notes && (
              <div className="sm:col-span-2 lg:col-span-3">
                <Field label="Notes">
                  <span className="whitespace-pre-line">{invoice.notes}</span>
                </Field>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ListOrdered className="size-4 text-primary" aria-hidden="true" />
            Line items
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {lines.length === 0 ? (
            <EmptyState
              icon={ListOrdered}
              title="No lines yet"
              description={canEdit ? "Add service and disbursement lines to this draft." : "This draft has no lines."}
              action={
                canEdit ? (
                  <Button asChild className="h-9">
                    <Link href={`/invoices/${invoice.id}/edit`}>Add lines</Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <InvoiceLinesTable lines={lines} taxes={taxes} taxCodes={taxCodes} currency={currency} />
          )}
          <div className="ml-auto w-full max-w-sm">
            <InvoiceTotals invoice={invoice} taxes={taxes} currency={currency} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
