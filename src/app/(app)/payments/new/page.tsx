import { randomUUID } from "node:crypto";

import type { Metadata } from "next";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { todayGh } from "@/features/dashboard/metrics";
import { PaymentForm } from "@/features/payments/components/payment-form";
import { depositAccounts, payableInvoices } from "@/features/payments/queries";
import { clientOptions } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Record payment" };

type Props = { searchParams: Promise<{ client?: string; invoice?: string }> };

/** A fresh id per form load: resubmitting the same form can never record the payment twice. */
const newSubmissionId = () => randomUUID();

export default async function NewPaymentPage({ searchParams }: Props) {
  const guard = await checkPermission("finance.manage");
  if (!guard.allowed) return <AccessDenied title="Record payment" />;
  const { ctx } = guard;
  const { client, invoice } = await searchParams;
  const db = await createClient();
  const [clients, invoices, accounts] = await Promise.all([
    clientOptions(db, ctx.company.id),
    payableInvoices(db, ctx.company.id),
    depositAccounts(db, ctx.company.id),
  ]);
  // Preselect from an invoice ("Record payment" on an invoice) or a client.
  const pre = invoices.find((i) => i.id === invoice);
  const clientId = pre?.clientId ?? (clients.some((c) => c.value === client) ? client : undefined);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Client payments"
        title="Record payment"
        description="The receipt number, exchange rate and ledger posting are set by the system when the payment is saved."
      />
      {clients.length === 0 || accounts.length === 0 ? (
        <p role="alert" className="rounded-md border border-warning/20 bg-warning-soft px-3 py-2 text-sm text-warning">
          {clients.length === 0 ? "There are no active clients yet." : "No cash, bank or mobile money account is set up in the chart of accounts."}
        </p>
      ) : (
        <Card className="shadow-surface">
          <CardContent>
            <PaymentForm
              clients={clients}
              invoices={invoices}
              accounts={accounts}
              submissionId={newSubmissionId()}
              today={todayGh()}
              defaults={{ clientId, invoiceId: pre?.id, currency: pre?.currency }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
