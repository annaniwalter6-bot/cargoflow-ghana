import type { Metadata } from "next";
import { Wallet } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { currencyOf, money } from "@/features/invoices/components/invoice-document";
import { paymentMethodLabel } from "@/features/payments/constants";
import { listPortalPayments } from "@/features/portal/invoices";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string) => dFmt.format(new Date(`${d}T00:00:00Z`));

/** The client's payment history (their own receipts only, from a client-safe database function). */
export default async function PortalPaymentsPage() {
  await requireClient();
  const db = await createClient();
  const { rows, error } = await listPortalPayments(db);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Client portal" title="Payments" description="Payments we have received from you and the invoices they were applied to." />
      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Your payment history could not be loaded. Please try again later.
        </p>
      ) : rows.length === 0 ? (
        <EmptyState icon={Wallet} title="No payments yet" description="Payments you make will appear here once they are recorded." />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-surface">
          <table className="w-full min-w-[40rem] text-sm" aria-label="Your payments">
            <thead className="bg-muted/40">
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Receipt</th>
                <th scope="col" className="px-3 py-2 font-medium">Date</th>
                <th scope="col" className="px-3 py-2 font-medium">Method</th>
                <th scope="col" className="px-3 py-2 font-medium">Applied to</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Amount</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.receipt_number} className="border-t" data-testid="portal-payment">
                  <td className="tabular px-3 py-2 font-medium">
                    {p.receipt_number}
                    {p.reference && <span className="block text-xs font-normal text-muted-foreground">{p.reference}</span>}
                  </td>
                  <td className="tabular px-3 py-2 whitespace-nowrap">{fmt(p.received_on)}</td>
                  <td className="px-3 py-2">{paymentMethodLabel(p.method)}</td>
                  <td className="tabular px-3 py-2 text-muted-foreground">{p.status === "reversed" ? "—" : (p.applied_to ?? "Held as credit")}</td>
                  <td className={`tabular px-3 py-2 text-right font-medium ${p.status === "reversed" ? "text-muted-foreground line-through" : ""}`}>
                    {money(p.amount, currencyOf(p.currency))}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge tone={p.status === "reversed" ? "neutral" : "success"} label={p.status === "reversed" ? "Reversed" : "Received"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
