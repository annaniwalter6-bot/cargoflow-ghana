import type { Metadata } from "next";
import Link from "next/link";

import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ExpenseForm } from "@/features/expenses/components/expense-forms";
import { ExpenseList, money, type ExpenseRow } from "@/features/expenses/components/expense-list";
import { expenseFormOptions } from "@/features/expenses/queries";
import { EXPENSE_KINDS, EXPENSE_KIND_LABELS, expenseKind, parseExpenseListParams, type ExpenseListParams } from "@/features/expenses/schemas";
import { ACTIVE_STATUSES } from "@/features/shipments/constants";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Expenses" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function href(p: Partial<ExpenseListParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.kind) sp.set("kind", p.kind);
  if (p.status) sp.set("status", p.status);
  if (p.shipmentId) sp.set("shipment", p.shipmentId);
  const s = sp.toString();
  return s ? `/finance?${s}` : "/finance";
}

export default async function ExpensesPage({ searchParams }: Props) {
  const guard = await checkPermission("finance.view");
  if (!guard.allowed) return <AccessDenied title="Expenses" />;
  const { ctx } = guard;
  const params = parseExpenseListParams(await searchParams);
  const canManage = hasPermission(ctx.permissions, "finance.manage");
  const db = await createClient();

  let query = db
    .from("expenses")
    .select("id, expense_number, incurred_on, description, amount, currency, exchange_rate, is_disbursement, shipment_id, status, reference, reversal_reason, expense_categories(name), suppliers(name), shipments(reference)")
    .eq("company_id", ctx.company.id)
    .order("incurred_on", { ascending: false })
    .order("expense_number", { ascending: false })
    .limit(200);
  if (params.status) query = query.eq("status", params.status);
  if (params.shipmentId) query = query.eq("shipment_id", params.shipmentId);
  if (params.kind === "disbursement") query = query.eq("is_disbursement", true);
  if (params.kind === "shipment") query = query.eq("is_disbursement", false).not("shipment_id", "is", null);
  if (params.kind === "operating") query = query.eq("is_disbursement", false).is("shipment_id", null);
  if (params.q) query = query.or(`description.ilike.%${params.q}%,expense_number.ilike.%${params.q}%,reference.ilike.%${params.q}%`);

  const [{ data }, options, shipmentsRes] = await Promise.all([
    query,
    canManage ? expenseFormOptions(db, ctx.company.id) : Promise.resolve(null),
    canManage
      ? db.from("shipments").select("id, reference, clients(name)").eq("company_id", ctx.company.id).in("status", [...ACTIVE_STATUSES, "completed"]).order("created_at", { ascending: false }).limit(300)
      : Promise.resolve({ data: [] as { id: string; reference: string; clients: { name: string } | null }[] }),
  ]);
  const rows = (data ?? []) as ExpenseRow[];
  const live = rows.filter((r) => r.status === "recorded");
  const totalBase = (k: string) =>
    live.filter((r) => expenseKind(r) === k).reduce((sum, r) => sum + Number(r.amount) * (r.currency === "GHS" ? 1 : Number(r.exchange_rate ?? 0)), 0);

  const kinds: { key: ExpenseListParams["kind"]; label: string }[] = [{ key: "", label: "All" }, ...EXPENSE_KINDS.map((k) => ({ key: k, label: EXPENSE_KIND_LABELS[k] }))];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses"
        description="Shipment costs, operating costs and client disbursements. Each expense posts to the ledger; corrections are made by reversal."
        actions={
          <Link href="/dashboard/finance" className="text-sm font-medium text-primary hover:underline">
            Financial dashboard
          </Link>
        }
      />

      {canManage && options && (
        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Record an expense</CardTitle>
            <CardDescription>Link it to a shipment to see the profit per shipment. Duties paid for a client are disbursements, not costs.</CardDescription>
          </CardHeader>
          <CardContent>
            <ExpenseForm
              shipments={(shipmentsRes.data ?? []).map((s) => ({ value: s.id, label: `${s.reference}${s.clients?.name ? ` · ${s.clients.name}` : ""}` }))}
              categories={options.categories}
              suppliers={options.suppliers}
              accounts={options.accounts}
            />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3" aria-label="Totals shown">
        {EXPENSE_KINDS.map((k) => (
          <div key={k} className="rounded-lg border bg-card px-4 py-3 shadow-surface">
            <p className="text-xs font-medium text-muted-foreground">{EXPENSE_KIND_LABELS[k]}s</p>
            <p className="tabular text-lg font-semibold">{money(totalBase(k), "GHS")}</p>
          </div>
        ))}
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">Totals of the expenses listed below (latest 200), in GHS at each expense&apos;s recorded rate. Reversed expenses are excluded.</p>

      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Expense kind" className="flex flex-wrap gap-1">
          {kinds.map((k) => (
            <Link
              key={k.key || "all"}
              href={href({ ...params, kind: k.key })}
              aria-current={params.kind === k.key ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm",
                params.kind === k.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {k.label}
            </Link>
          ))}
        </nav>
        <form action="/finance" className="ml-auto flex gap-2" role="search">
          {params.kind && <input type="hidden" name="kind" value={params.kind} />}
          <label htmlFor="exp-q" className="sr-only">
            Search expenses
          </label>
          <input
            id="exp-q"
            name="q"
            defaultValue={params.q}
            placeholder="Description, number or reference"
            className="h-9 w-64 rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
          />
          <button type="submit" className="h-9 rounded-md border bg-card px-3 text-sm font-medium hover:bg-muted">
            Search
          </button>
        </form>
      </div>
      {params.shipmentId && (
        <p className="text-sm">
          <StatusBadge tone="info" label="Filtered to one shipment" />{" "}
          <Link href={href({ ...params, shipmentId: "" })} className="text-primary hover:underline">
            Show all
          </Link>
        </p>
      )}
      <ExpenseList rows={rows} canManage={canManage} showShipment />
    </div>
  );
}
