import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ListOrdered, Lock, Undo2, Wallet } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTimestamp } from "@/features/invoices/components/invoice-approval";
import { currencyOf, money } from "@/features/invoices/components/invoice-document";
import { invoiceStatusLabel, invoiceStatusTone } from "@/features/invoices/constants";
import { AllocateCreditForm, ReversePaymentForm } from "@/features/payments/components/payment-actions";
import { paymentMethodLabel, paymentStatusLabel, paymentStatusTone } from "@/features/payments/constants";
import { loadPayment, payableInvoices } from "@/features/payments/queries";
import { profileNames } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Payment" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ recorded?: string; event?: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string) => dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));

const EVENTS: Record<string, string> = {
  allocated: "Credit applied. The invoice balances below are updated.",
  reversed: "Payment reversed. Invoice balances are restored and the receipt is kept as reversed.",
};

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

export default async function PaymentPage({ params, searchParams }: Props) {
  const guard = await checkPermission("finance.view");
  if (!guard.allowed) return <AccessDenied title="Payment" />;
  const { ctx } = guard;
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { recorded, event } = await searchParams;

  const db = await createClient();
  const bundle = await loadPayment(db, ctx.company.id, id);
  if (!bundle) notFound();
  const { payment, allocations, allocated, unallocated } = bundle;
  const currency = currencyOf(payment.currency);
  const canManage = hasPermission(ctx.permissions, "finance.manage");
  const isRecorded = payment.status === "recorded";
  const hasCredit = isRecorded && Number(unallocated) > 0;
  const [names, creditTargets] = await Promise.all([
    profileNames(db, [payment.created_by, payment.reversed_by]),
    hasCredit && canManage ? payableInvoices(db, ctx.company.id, payment.client_id) : Promise.resolve([]),
  ]);
  const banner = recorded ? "Payment recorded." : event ? EVENTS[event] : undefined;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Client payment"
        title={payment.receipt_number}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge tone={paymentStatusTone(payment.status)} label={paymentStatusLabel(payment.status)} data-testid="payment-status" />
            <span>{payment.clients?.name}</span>
          </span>
        }
        actions={
          <Button asChild variant="outline" className="h-9">
            <a href={`/api/payments/${payment.id}/receipt`} download>
              <Download className="size-4" aria-hidden="true" />
              Download receipt
            </a>
          </Button>
        }
      />

      {banner && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success" data-testid="payment-event">
          {banner}
        </p>
      )}
      {!isRecorded && (
        <div className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger" data-testid="payment-reversed">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Reversed {formatTimestamp(payment.reversed_at)}
            {payment.reversed_by ? ` by ${names.get(payment.reversed_by) ?? "a user"}` : ""}. Reason: {payment.reversal_reason}
          </span>
        </div>
      )}

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Wallet className="size-4 text-primary" aria-hidden="true" />
            Payment
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Amount received" testId="payment-amount">
              <span className="tabular text-base font-semibold">{money(payment.amount, currency)}</span>
            </Field>
            <Field label="Date received">{fmtDate(payment.received_on)}</Field>
            <Field label="Client">
              <Link href={`/clients/${payment.client_id}`} className="text-primary hover:underline">
                {payment.clients?.name}
              </Link>
            </Field>
            <Field label="Method">{paymentMethodLabel(payment.method)}</Field>
            <Field label="Transaction reference">{payment.reference}</Field>
            <Field label="Deposited to">{payment.ledger_accounts ? `${payment.ledger_accounts.code} · ${payment.ledger_accounts.name}` : null}</Field>
            <Field label="Currency" testId="payment-currency">
              {payment.currency}
              {payment.currency !== "GHS" && payment.exchange_rate ? (
                <span className="block text-xs text-muted-foreground">Rate {Number(payment.exchange_rate)} GHS per {payment.currency}</span>
              ) : null}
            </Field>
            <Field label="Recorded by">
              {payment.created_by ? names.get(payment.created_by) : null}
              <span className="block text-xs text-muted-foreground">{formatTimestamp(payment.created_at)}</span>
            </Field>
            {payment.notes && (
              <div className="sm:col-span-2 lg:col-span-4">
                <Field label="Description">
                  <span className="whitespace-pre-line">{payment.notes}</span>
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
            Allocation
          </CardTitle>
          <CardDescription>Invoice balances and statuses are maintained by the system.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {allocations.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not applied to any invoice yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm" aria-label="Payment allocation">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Invoice</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Applied</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Invoice total</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Balance now</th>
                    <th scope="col" className="py-2 font-medium">Invoice status</th>
                  </tr>
                </thead>
                <tbody>
                  {allocations.map((a) => (
                    <tr key={a.id} className="border-b last:border-0" data-testid="allocation-row">
                      <td className="py-2 pr-3">
                        <Link href={`/invoices/${a.invoice_id}`} className="tabular font-medium text-primary hover:underline">
                          {a.invoices?.invoice_number ?? "Invoice"}
                        </Link>
                        {a.reversed_at && <span className="ml-2 text-xs text-danger">reversed</span>}
                        {a.fx_journal_entry_id && <span className="block text-xs text-muted-foreground">Exchange difference posted</span>}
                      </td>
                      <td className={`tabular py-2 pr-3 text-right font-medium ${a.reversed_at ? "text-muted-foreground line-through" : ""}`}>{money(a.amount, currency)}</td>
                      <td className="tabular py-2 pr-3 text-right">{money(a.invoices?.total, currency)}</td>
                      <td className="tabular py-2 pr-3 text-right" data-testid="allocation-balance">{money(a.invoices?.balance_due, currency)}</td>
                      <td className="py-2">
                        {a.invoices && <StatusBadge tone={invoiceStatusTone(a.invoices.status)} label={invoiceStatusLabel(a.invoices.status)} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <dl className="ml-auto grid w-full max-w-sm gap-1 text-sm" aria-label="Allocation summary">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Applied to invoices</dt>
              <dd className="tabular" data-testid="payment-allocated">{money(isRecorded ? allocated : "0.00", currency)}</dd>
            </div>
            <div className="flex justify-between gap-4 border-t pt-1 font-medium">
              <dt>Client credit (unapplied)</dt>
              <dd className="tabular" data-testid="payment-unallocated">{money(unallocated, currency)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {canManage && isRecorded && (
        <div className="grid gap-6 lg:grid-cols-2">
          {hasCredit && (
            <Card className="shadow-surface">
              <CardHeader>
                <CardTitle className="text-sm">Apply remaining credit</CardTitle>
                <CardDescription>Use the unapplied {money(unallocated, currency)} on this client&apos;s unpaid {payment.currency} invoices.</CardDescription>
              </CardHeader>
              <CardContent>
                <AllocateCreditForm
                  paymentId={payment.id}
                  currency={payment.currency}
                  unallocated={unallocated}
                  invoices={creditTargets.filter((i) => i.currency === payment.currency)}
                />
              </CardContent>
            </Card>
          )}
          <Card className="shadow-surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Undo2 className="size-4 text-primary" aria-hidden="true" />
                Reverse
              </CardTitle>
              <CardDescription>For a bounced or mistaken payment. Nothing is deleted.</CardDescription>
            </CardHeader>
            <CardContent>
              <ReversePaymentForm paymentId={payment.id} />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
