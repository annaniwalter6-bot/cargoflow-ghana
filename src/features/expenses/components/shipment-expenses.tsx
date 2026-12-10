import Link from "next/link";
import { Wallet } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { shipmentFinancials } from "@/features/reports/queries";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { expenseFormOptions } from "../queries";
import { ExpenseForm } from "./expense-forms";
import { ExpenseList, money, type ExpenseRow } from "./expense-list";

/** Case-file tab (finance roles): profit for this shipment, its expenses and the entry form. */
export async function ShipmentExpenses({ companyId, shipmentId, canManage, locked }: { companyId: string; shipmentId: string; canManage: boolean; locked: boolean }) {
  const db = await createClient();
  const [fin, rowsRes, options] = await Promise.all([
    shipmentFinancials(db, shipmentId),
    db
      .from("expenses")
      .select("id, expense_number, incurred_on, description, amount, currency, exchange_rate, is_disbursement, shipment_id, status, reference, reversal_reason, expense_categories(name), suppliers(name)")
      .eq("shipment_id", shipmentId)
      .eq("company_id", companyId)
      .order("incurred_on", { ascending: false })
      .order("expense_number", { ascending: false }),
    canManage ? expenseFormOptions(db, companyId) : Promise.resolve(null),
  ]);
  const rows = (rowsRes.data ?? []) as ExpenseRow[];
  const margin = fin ? Number(fin.margin_base) : 0;

  return (
    <div className="space-y-4">
      {fin && (
        <section aria-label="Profit for this shipment" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Figure label="Revenue (services)" value={money(fin.revenue_base, "GHS")} note="Issued invoices, excluding tax" />
          <Figure label="Shipment costs" value={money(fin.cost_base, "GHS")} note="Recorded expenses, excluding disbursements" />
          <Figure
            label="Margin"
            value={`${money(fin.margin_base, "GHS")}${fin.margin_pct !== null ? ` · ${fin.margin_pct}%` : ""}`}
            tone={margin < 0 ? "danger" : fin.revenue_base > 0 ? "success" : undefined}
            note={fin.revenue_base > 0 ? undefined : "No issued invoice yet"}
          />
          <Figure
            label="Client disbursements"
            value={money(fin.disbursements_paid_base, "GHS")}
            note={`${money(fin.disbursements_invoiced_base, "GHS")} charged back on invoices`}
          />
        </section>
      )}
      <Card className="shadow-surface">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Wallet className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-sm">Expenses on this shipment</CardTitle>
            </div>
            <CardDescription>Finance staff only. Amounts are converted to GHS at each expense&apos;s recorded rate.</CardDescription>
          </div>
          <Link href={`/finance?shipment=${shipmentId}`} className="shrink-0 text-xs font-medium text-primary hover:underline">
            Open in Expenses
          </Link>
        </CardHeader>
        <CardContent className="space-y-4">
          <ExpenseList rows={rows} canManage={canManage} />
          {canManage && options && !locked && (
            <details className="rounded-md border border-dashed p-3" open={rows.length === 0}>
              <summary className="cursor-pointer text-sm font-medium">Record an expense for this shipment</summary>
              <div className="pt-3">
                <ExpenseForm shipmentId={shipmentId} categories={options.categories} suppliers={options.suppliers} accounts={options.accounts} />
              </div>
            </details>
          )}
          {canManage && locked && <p className="text-xs text-muted-foreground">This case is cancelled. Record late costs from the Expenses page if needed.</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function Figure({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "danger" | "success" }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3 shadow-surface">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn("tabular text-lg font-semibold", tone === "danger" && "text-danger", tone === "success" && "text-success")}>{value}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
