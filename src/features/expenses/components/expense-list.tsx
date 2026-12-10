import Link from "next/link";

import { StatusBadge } from "@/components/data/status-badge";
import { moneyString } from "@/features/invoices/constants";
import { formatMoney, isCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";

import { EXPENSE_KIND_LABELS, expenseKind } from "../schemas";
import { ReverseExpenseForm } from "./expense-forms";

export type ExpenseRow = {
  id: string;
  expense_number: string;
  incurred_on: string;
  description: string;
  amount: number;
  currency: string;
  exchange_rate: number | null;
  is_disbursement: boolean;
  shipment_id: string | null;
  status: string;
  reference: string | null;
  reversal_reason: string | null;
  expense_categories: { name: string } | null;
  suppliers: { name: string } | null;
  shipments?: { reference: string } | null;
};

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string) => dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
export const money = (amount: number | string | null | undefined, currency: string) =>
  isCurrency(currency) ? formatMoney(moneyString(amount), currency) : `${moneyString(amount)} ${currency}`;

/** Expenses as a compact list; reversal form for finance managers. */
export function ExpenseList({ rows, canManage, showShipment = false }: { rows: ExpenseRow[]; canManage: boolean; showShipment?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No expenses recorded.</p>;
  return (
    <ul className="divide-y rounded-md border" aria-label="Expenses">
      {rows.map((e) => {
        const reversed = e.status === "reversed";
        const kind = expenseKind(e);
        return (
          <li key={e.id} className="space-y-2 px-3 py-2 text-sm" data-testid="expense">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={cn("tabular font-medium", reversed && "text-muted-foreground line-through")}>{e.expense_number}</span>
              <span className="text-xs text-muted-foreground">{fmtDate(e.incurred_on)}</span>
              <StatusBadge tone={kind === "disbursement" ? "info" : kind === "shipment" ? "neutral" : "neutral"} label={EXPENSE_KIND_LABELS[kind]} dot={false} />
              {reversed && <StatusBadge tone="warning" label="Reversed" />}
              <span className={cn("ml-auto tabular font-medium", reversed && "text-muted-foreground line-through")}>{money(e.amount, e.currency)}</span>
            </div>
            <p className={cn(reversed && "text-muted-foreground")}>
              {e.description}
              <span className="text-xs text-muted-foreground">
                {" · "}
                {[
                  e.expense_categories?.name,
                  e.suppliers?.name,
                  e.reference ? `ref ${e.reference}` : null,
                  e.currency !== "GHS" && e.exchange_rate ? `at ${e.exchange_rate}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {showShipment && e.shipment_id && e.shipments && (
                <>
                  {" · "}
                  <Link href={`/shipments/${e.shipment_id}?tab=expenses`} className="tabular text-xs font-medium text-primary hover:underline">
                    {e.shipments.reference}
                  </Link>
                </>
              )}
            </p>
            {reversed && e.reversal_reason && <p className="text-xs text-muted-foreground">Reversed: {e.reversal_reason}</p>}
            {canManage && !reversed && (
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">Reverse this expense</summary>
                <div className="pt-2">
                  <ReverseExpenseForm expenseId={e.id} shipmentId={e.shipment_id} expenseNumber={e.expense_number} />
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
