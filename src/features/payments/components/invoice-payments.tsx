import Link from "next/link";
import { Wallet } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { money } from "@/features/invoices/components/invoice-document";
import type { Currency } from "@/lib/money";

import { paymentMethodLabel } from "../constants";
import type { InvoicePaymentRow } from "../queries";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string) => dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));

/** Payment history of an invoice: every allocation (reversed ones stay listed) and the stored balance. */
export function InvoicePaymentHistory({ rows, currency, balanceDue }: { rows: InvoicePaymentRow[] | null; currency: Currency; balanceDue: number | null }) {
  return (
    <Card className="shadow-surface">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Wallet className="size-4 text-primary" aria-hidden="true" />
          Payments
        </CardTitle>
        <CardDescription>
          Outstanding balance: <span className="tabular font-medium text-foreground" data-testid="invoice-payments-balance">{money(balanceDue, currency)}</span>
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows === null ? (
          <p className="text-sm text-muted-foreground">The payment history could not be loaded.</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments applied yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm" aria-label="Payments applied to this invoice">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Receipt</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Received</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Method</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Applied</th>
                  <th scope="col" className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const reversed = Boolean(r.reversed_at) || r.client_payments?.status === "reversed";
                  return (
                    <tr key={r.id} className="border-b last:border-0" data-testid="invoice-payment">
                      <td className="py-2 pr-3">
                        {r.client_payments ? (
                          <Link href={`/payments/${r.client_payments.id}`} className="tabular font-medium text-primary hover:underline">
                            {r.client_payments.receipt_number}
                          </Link>
                        ) : (
                          "—"
                        )}
                        {r.client_payments?.reference && <span className="block text-xs text-muted-foreground">{r.client_payments.reference}</span>}
                      </td>
                      <td className="tabular py-2 pr-3 whitespace-nowrap">{r.client_payments ? fmtDate(r.client_payments.received_on) : "—"}</td>
                      <td className="py-2 pr-3">{r.client_payments ? paymentMethodLabel(r.client_payments.method) : "—"}</td>
                      <td className={`tabular py-2 pr-3 text-right font-medium ${reversed ? "text-muted-foreground line-through" : ""}`}>{money(r.amount, currency)}</td>
                      <td className="py-2">
                        <StatusBadge tone={reversed ? "danger" : "success"} label={reversed ? "Reversed" : "Applied"} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
