import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Banknote, FileText, Pencil } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ExpenseForm } from "@/features/expenses/components/expense-forms";
import { money } from "@/features/expenses/components/expense-list";
import { expenseFormOptions } from "@/features/expenses/queries";
import { paymentMethodLabel } from "@/features/payments/constants";
import { ReverseSupplierPaymentForm, SupplierActiveToggle, SupplierForm, SupplierPaymentForm } from "@/features/suppliers/components/supplier-forms";
import { BILL_STATE_LABELS, billState, supplierTypeLabel } from "@/features/suppliers/constants";
import { ACTIVE_STATUSES } from "@/features/shipments/constants";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Supplier" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "—");
const STATE_TONES = { paid: "success", part_paid: "warning", unpaid: "neutral" } as const;

export default async function SupplierPage({ params }: Props) {
  const guard = await checkPermission("finance.view");
  if (!guard.allowed) return <AccessDenied title="Supplier" />;
  const { ctx } = guard;
  const { id } = await params;
  const canManage = hasPermission(ctx.permissions, "finance.manage");
  const db = await createClient();
  const { data: supplier } = UUID_RE.test(id)
    ? await db.from("suppliers").select("*").eq("id", id).eq("company_id", ctx.company.id).maybeSingle()
    : { data: null };
  if (!supplier) {
    return (
      <div className="space-y-4">
        <PageHeader title="Supplier" />
        <EmptyState icon={FileText} title="Supplier not found" description="It may belong to another company." />
      </div>
    );
  }

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Accra" });
  const [balanceRes, billsRes, paymentsRes, options, shipmentsRes] = await Promise.all([
    db.rpc("supplier_balances", { p_company_id: ctx.company.id }),
    db.rpc("supplier_open_bills", { p_company_id: ctx.company.id, p_supplier_id: id }),
    db
      .from("supplier_payments")
      .select("id, payment_number, paid_on, amount, currency, exchange_rate, method, reference, notes, status, reversal_reason")
      .eq("supplier_id", id)
      .eq("company_id", ctx.company.id)
      .order("paid_on", { ascending: false })
      .order("payment_number", { ascending: false })
      .limit(200),
    canManage ? expenseFormOptions(db, ctx.company.id) : Promise.resolve(null),
    canManage
      ? db.from("shipments").select("id, reference, clients(name)").eq("company_id", ctx.company.id).in("status", [...ACTIVE_STATUSES, "completed"]).order("created_at", { ascending: false }).limit(300)
      : Promise.resolve({ data: [] as { id: string; reference: string; clients: { name: string } | null }[] }),
  ]);
  const balance = (balanceRes.data ?? []).find((b) => b.supplier_id === id);
  const bills = billsRes.data ?? [];
  const payments = paymentsRes.data ?? [];
  const owed = Number(balance?.owed_base ?? 0);
  const overdue = Number(balance?.overdue_base ?? 0);

  return (
    <div className="space-y-5">
      <Link href="/suppliers" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        All suppliers
      </Link>
      <PageHeader
        eyebrow={`Supplier · ${supplierTypeLabel(supplier.supplier_type)}`}
        title={supplier.name}
        description={
          [
            supplier.payment_terms_days ? `Pays at ${supplier.payment_terms_days} days` : "Due on receipt",
            supplier.phone,
            supplier.email,
            supplier.tin ? `TIN ${supplier.tin}` : null,
          ]
            .filter(Boolean)
            .join(" · ")
        }
        actions={!supplier.is_active ? <StatusBadge tone="neutral" label="Inactive" /> : undefined}
      />

      <div className="grid gap-3 sm:grid-cols-3" aria-label="Balance">
        <div className="rounded-lg border bg-card px-4 py-3 shadow-surface" data-testid="supplier-owed">
          <p className="text-xs font-medium text-muted-foreground">We owe</p>
          <p className="tabular text-xl font-semibold">{money(owed, "GHS")}</p>
          <p className="text-xs text-muted-foreground">From the ledger, GHS at recorded rates</p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3 shadow-surface" data-testid="supplier-overdue">
          <p className="text-xs font-medium text-muted-foreground">Overdue</p>
          <p className={cn("tabular text-xl font-semibold", overdue > 0 && "text-danger")}>{money(overdue, "GHS")}</p>
          <p className="text-xs text-muted-foreground">{balance?.oldest_unpaid_due ? `Oldest unpaid bill due ${fmt(balance.oldest_unpaid_due)}` : "No unpaid bills"}</p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3 shadow-surface">
          <p className="text-xs font-medium text-muted-foreground">Last payment</p>
          <p className="tabular text-xl font-semibold">{fmt(balance?.last_payment_on ?? null)}</p>
          <p className="text-xs text-muted-foreground">{payments.filter((p) => p.status === "recorded").length} payment(s) recorded</p>
        </div>
      </div>

      {canManage && options && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="shadow-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Banknote className="size-4 text-primary" aria-hidden="true" />
                <CardTitle className="text-sm">Pay this supplier</CardTitle>
              </div>
              <CardDescription>Reduces what you owe and posts to the ledger. The oldest bills count as paid first.</CardDescription>
            </CardHeader>
            <CardContent>
              <SupplierPaymentForm
                supplierId={supplier.id}
                submissionId={crypto.randomUUID()}
                accounts={options.accounts}
                suggestedAmount={overdue > 0 ? overdue.toFixed(2) : undefined}
              />
            </CardContent>
          </Card>
          <Card className="shadow-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-primary" aria-hidden="true" />
                <CardTitle className="text-sm">Record a bill</CardTitle>
              </div>
              <CardDescription>An invoice from this supplier. Link it to a shipment to count it in that shipment&apos;s profit.</CardDescription>
            </CardHeader>
            <CardContent>
              <ExpenseForm
                fixedSupplier={{ id: supplier.id, name: supplier.name }}
                submitLabel="Record bill"
                shipments={(shipmentsRes.data ?? []).map((s) => ({ value: s.id, label: `${s.reference}${s.clients?.name ? ` · ${s.clients.name}` : ""}` }))}
                categories={options.categories}
                suppliers={options.suppliers}
                accounts={options.accounts}
              />
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="text-sm">Bills ({bills.length})</CardTitle>
          <CardDescription>Expenses owed to this supplier. Amounts in GHS at each bill&apos;s recorded rate; the original amount is shown beside it.</CardDescription>
        </CardHeader>
        <CardContent>
          {bills.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bills recorded. Expenses paid at once are listed under Expenses.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-sm" aria-label="Bills">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Bill</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Due</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Amount</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Unpaid</th>
                    <th scope="col" className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((b) => {
                    const state = billState(Number(b.amount_base), Number(b.unpaid_base));
                    const late = state !== "paid" && b.due_on < today;
                    return (
                      <tr key={b.expense_id} className="border-b last:border-0" data-testid="supplier-bill">
                        <td className="py-2 pr-3">
                          <span className="tabular font-medium">{b.expense_number}</span>
                          <span className="text-xs text-muted-foreground"> · {fmt(b.incurred_on)}</span>
                          <p className="text-xs text-muted-foreground">
                            {b.description}
                            {b.reference ? ` · ref ${b.reference}` : ""}
                            {b.shipment_id && b.shipment_reference ? (
                              <>
                                {" · "}
                                <Link href={`/shipments/${b.shipment_id}?tab=expenses`} className="tabular font-medium text-primary hover:underline">
                                  {b.shipment_reference}
                                </Link>
                              </>
                            ) : null}
                          </p>
                        </td>
                        <td className={cn("tabular py-2 pr-3", late && "font-medium text-danger")}>{fmt(b.due_on)}</td>
                        <td className="tabular py-2 pr-3 text-right">
                          {money(b.amount_base, "GHS")}
                          {b.currency !== "GHS" && <span className="block text-xs text-muted-foreground">{money(b.amount, b.currency)}</span>}
                        </td>
                        <td className="tabular py-2 pr-3 text-right font-medium">{state === "paid" ? "—" : money(b.unpaid_base, "GHS")}</td>
                        <td className="py-2">
                          <StatusBadge tone={late ? "danger" : STATE_TONES[state]} label={late ? "Overdue" : BILL_STATE_LABELS[state]} />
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

      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="text-sm">Payments ({payments.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments to this supplier yet.</p>
          ) : (
            <ul className="divide-y rounded-md border" aria-label="Payments to this supplier">
              {payments.map((p) => {
                const reversed = p.status === "reversed";
                return (
                  <li key={p.id} className="space-y-2 px-3 py-2 text-sm" data-testid="supplier-payment">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className={cn("tabular font-medium", reversed && "text-muted-foreground line-through")}>{p.payment_number}</span>
                      <span className="text-xs text-muted-foreground">
                        {fmt(p.paid_on)} · {paymentMethodLabel(p.method)}
                        {p.reference ? ` · ${p.reference}` : ""}
                        {p.currency !== "GHS" && p.exchange_rate ? ` · at ${p.exchange_rate}` : ""}
                      </span>
                      {reversed && <StatusBadge tone="warning" label="Reversed" />}
                      <span className={cn("ml-auto tabular font-medium", reversed && "text-muted-foreground line-through")}>{money(p.amount, p.currency)}</span>
                    </div>
                    {p.notes && <p className="text-xs text-muted-foreground">{p.notes}</p>}
                    {reversed && p.reversal_reason && <p className="text-xs text-muted-foreground">Reversed: {p.reversal_reason}</p>}
                    {canManage && !reversed && (
                      <details>
                        <summary className="cursor-pointer text-xs text-muted-foreground">Reverse this payment</summary>
                        <div className="pt-2">
                          <ReverseSupplierPaymentForm paymentId={p.id} supplierId={supplier.id} paymentNumber={p.payment_number} />
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {canManage && (
        <details className="rounded-md border bg-card p-4 shadow-surface">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit supplier details
          </summary>
          <div className="space-y-4 pt-4">
            <SupplierForm
              initial={{
                id: supplier.id,
                name: supplier.name,
                supplierType: supplier.supplier_type,
                phone: supplier.phone ?? "",
                email: supplier.email ?? "",
                tin: supplier.tin ?? "",
                address: supplier.address ?? "",
                paymentTermsDays: supplier.payment_terms_days === null ? "" : String(supplier.payment_terms_days),
                notes: supplier.notes ?? "",
              }}
            />
            <div className="border-t pt-3">
              <p className="mb-2 text-xs text-muted-foreground">
                {supplier.is_active ? "Inactive suppliers are hidden when recording new expenses. Their history stays." : "This supplier is hidden when recording new expenses."}
              </p>
              <SupplierActiveToggle supplierId={supplier.id} active={supplier.is_active} />
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
