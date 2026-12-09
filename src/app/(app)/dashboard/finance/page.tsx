import type { Metadata } from "next";
import Link from "next/link";
import {
  AlarmClock,
  Banknote,
  Building,
  HandCoins,
  Receipt,
  ReceiptText,
  Ship,
  TrendingUp,
} from "lucide-react";

import { KpiCard } from "@/components/data/kpi-card";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { todayGh } from "@/features/dashboard/metrics";
import { loadFinanceDashboard, type FinanceDashboard } from "@/features/finance-dashboard/data";
import { PERIOD_LABELS, PERIOD_PRESETS, parsePeriod } from "@/features/finance-dashboard/period";
import { moneyString } from "@/features/invoices/constants";
import { paymentMethodLabel } from "@/features/payments/constants";
import { checkPermission } from "@/lib/auth/guards";
import { formatMoney, isCurrency, subtractMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Financial dashboard" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const ghs = (v: number | string | null | undefined) => formatMoney(moneyString(v), "GHS");
const inCur = (v: number, c: string) => (isCurrency(c) ? formatMoney(moneyString(v), c) : `${c} ${moneyString(v)}`);
const n = (v: number) => new Intl.NumberFormat("en-GB").format(v);
const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string) => dFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const byCurrency = (rows: { currency: string; count: number; total: number }[]) =>
  rows.length > 1 ? rows.map((r) => `${inCur(r.total, r.currency)} (${n(r.count)})`).join(" · ") : null;

const RECENT_KIND: Record<string, { label: string; href: (id: string) => string | null }> = {
  invoice: { label: "Invoice issued", href: (id) => `/invoices/${id}` },
  payment: { label: "Client payment", href: (id) => `/payments/${id}` },
  expense: { label: "Expense", href: () => null },
  supplier_payment: { label: "Supplier payment", href: () => null },
};

function Section({ title, description, children, id }: { title: string; description?: string; children: React.ReactNode; id: string }) {
  return (
    <Card className="shadow-surface" data-testid={id}>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

export default async function FinancialDashboardPage({ searchParams }: Props) {
  const guard = await checkPermission("finance.view");
  if (!guard.allowed) return <AccessDenied title="Financial dashboard" />;
  const { ctx } = guard;
  const period = parsePeriod(await searchParams, todayGh());
  const db = await createClient();
  const d: FinanceDashboard | null = await loadFinanceDashboard(db, ctx.company.id, period.from, period.to);

  const periodLabel = period.preset === "custom" ? `${fmt(period.from)} – ${fmt(period.to)}` : `${PERIOD_LABELS[period.preset]} (${fmt(period.from)} – ${fmt(period.to)})`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Financial dashboard"
        description="Figures come straight from issued invoices, recorded payments and expenses. Amounts are in GHS at each document's own exchange rate."
        actions={
          <Button asChild variant="outline" className="h-9">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        }
      />

      <form method="get" className="flex flex-col gap-2 rounded-lg border bg-card p-3 shadow-surface sm:flex-row sm:flex-wrap sm:items-end" aria-label="Reporting period">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Period
          <select
            name="period"
            defaultValue={period.preset}
            className="h-9 rounded-md border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
          >
            {PERIOD_PRESETS.map((p) => (
              <option key={p} value={p}>
                {PERIOD_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          From (custom)
          <Input type="date" name="from" defaultValue={period.from} className="h-9" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          To (custom)
          <Input type="date" name="to" defaultValue={period.to} className="h-9" />
        </label>
        <Button type="submit" className="h-9">
          Apply
        </Button>
        <p className="text-xs text-muted-foreground sm:ml-auto" data-testid="finance-period">
          {periodLabel}
        </p>
      </form>

      {!d ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          The financial figures could not be loaded. Please try again.
        </p>
      ) : (
        <>
          <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Invoiced (period)"
              icon={ReceiptText}
              financial
              value={ghs(d.invoiced.total_base)}
              caption={`${n(d.invoiced.count)} issued invoice${d.invoiced.count === 1 ? "" : "s"}${byCurrency(d.invoiced.by_currency) ? ` · ${byCurrency(d.invoiced.by_currency)}` : ""}`}
            />
            <KpiCard
              title="Forwarding revenue (period)"
              icon={TrendingUp}
              financial
              value={ghs(d.invoiced.services_base)}
              caption={`Services only; excludes ${ghs(d.invoiced.tax_base)} tax and ${ghs(d.invoiced.disbursements_base)} disbursements`}
            />
            <KpiCard
              title="Payments received (period)"
              icon={Banknote}
              financial
              value={ghs(d.received.total_base)}
              caption={`${n(d.received.count)} payment${d.received.count === 1 ? "" : "s"}${byCurrency(d.received.by_currency) ? ` · ${byCurrency(d.received.by_currency)}` : ""}`}
            />
            <KpiCard
              title="Outstanding receivables"
              icon={Receipt}
              financial
              value={ghs(d.receivables.total_base)}
              caption={`${n(d.receivables.count)} open invoice${d.receivables.count === 1 ? "" : "s"} as of ${fmt(d.as_of)}`}
            />
            <KpiCard
              title="Overdue invoices"
              icon={AlarmClock}
              financial
              value={n(d.overdue.count)}
              caption={`${ghs(d.overdue.total_base)} past due as of ${fmt(d.as_of)}`}
            />
            <KpiCard title="Operating expenses (period)" icon={Building} financial value={ghs(d.expenses.operating_base)} caption={`${n(d.expenses.operating_count)} expense(s) not linked to a shipment`} />
            <KpiCard title="Shipment expenses (period)" icon={Ship} financial value={ghs(d.expenses.shipment_base)} caption={`${n(d.expenses.shipment_count)} expense(s) linked to shipments`} />
            <KpiCard
              title="Recoverable disbursements (period)"
              icon={HandCoins}
              financial
              value={ghs(d.expenses.disbursement_base)}
              caption={`${n(d.expenses.disbursement_count)} paid on clients' behalf; not revenue or cost`}
            />
          </section>

          <Section
            id="finance-profitability"
            title="Shipment profitability"
            description="Shipments with invoices or costs in the period. Revenue = service lines of issued invoices; costs = shipment expenses; disbursements are recovered from the client and excluded. Invoices not linked to a shipment are not attributed."
          >
            {d.shipments.length === 0 ? (
              <Empty>No shipment has invoices or costs in this period.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[42rem] text-sm" aria-label="Shipment profitability">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pr-3 font-medium">Shipment</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Client</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Revenue</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Costs</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Margin</th>
                      <th scope="col" className="py-2 text-right font-medium">Disbursements</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.shipments.map((s) => {
                      const margin = subtractMoney(moneyString(s.revenue_base), moneyString(s.cost_base));
                      const pct = Number(s.revenue_base) > 0 ? `${((Number(margin) / Number(s.revenue_base)) * 100).toFixed(1)}%` : "—";
                      return (
                        <tr key={s.id} className="border-b last:border-0" data-testid="profitability-row">
                          <td className="py-2 pr-3">
                            <Link href={`/shipments/${s.id}`} className="tabular font-medium text-primary hover:underline">
                              {s.reference}
                            </Link>
                          </td>
                          <td className="max-w-48 truncate py-2 pr-3">{s.client_name}</td>
                          <td className="tabular py-2 pr-3 text-right">{ghs(s.revenue_base)}</td>
                          <td className="tabular py-2 pr-3 text-right">{ghs(s.cost_base)}</td>
                          <td className={`tabular py-2 pr-3 text-right font-medium ${Number(margin) < 0 ? "text-danger" : ""}`}>
                            {ghs(margin)} <span className="text-xs font-normal text-muted-foreground">{pct}</span>
                          </td>
                          <td className="tabular py-2 text-right text-muted-foreground">{ghs(s.disbursement_base)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section id="finance-ageing" title="Receivables ageing" description={`Open balances by days past due, as of ${fmt(d.as_of)}.`}>
              <dl className="grid gap-1 text-sm">
                {(
                  [
                    ["Not yet due", d.receivables.ageing.current],
                    ["1–30 days", d.receivables.ageing.d1_30],
                    ["31–60 days", d.receivables.ageing.d31_60],
                    ["61–90 days", d.receivables.ageing.d61_90],
                    ["Over 90 days", d.receivables.ageing.d90_plus],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 border-b py-1.5 last:border-0">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular">{ghs(value)}</dd>
                  </div>
                ))}
              </dl>
              {d.overdue.items.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Most overdue</p>
                  <ul className="divide-y text-sm" aria-label="Overdue invoices">
                    {d.overdue.items.map((o) => (
                      <li key={o.id} className="flex items-center justify-between gap-3 py-1.5" data-testid="overdue-invoice">
                        <span className="min-w-0">
                          <Link href={`/invoices/${o.id}`} className="tabular font-medium text-primary hover:underline">
                            {o.invoice_number}
                          </Link>
                          <span className="block truncate text-xs text-muted-foreground">{o.client_name}</span>
                        </span>
                        <span className="text-right">
                          <span className="tabular block">{inCur(o.balance_due, o.currency)}</span>
                          <span className="block text-xs text-danger">{o.days_overdue} days overdue</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>

            <Section id="finance-breakdowns" title="Breakdowns" description="Payments by method and expenses by category in the period.">
              <div className="space-y-5">
                {d.received.by_method.length === 0 ? (
                  <Empty>No payments received in this period.</Empty>
                ) : (
                  <table className="w-full text-sm" aria-label="Payments by method">
                    <tbody>
                      {d.received.by_method.map((m) => (
                        <tr key={m.method} className="border-b last:border-0">
                          <td className="py-1.5 pr-3">{paymentMethodLabel(m.method)}</td>
                          <td className="py-1.5 pr-3 text-xs text-muted-foreground">{n(m.count)}</td>
                          <td className="tabular py-1.5 text-right">{ghs(m.total_base)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {d.expenses.by_category.length === 0 ? (
                  <Empty>No expenses recorded in this period.</Empty>
                ) : (
                  <table className="w-full text-sm" aria-label="Expenses by category">
                    <tbody>
                      {d.expenses.by_category.map((c) => (
                        <tr key={`${c.category}-${c.kind}`} className="border-b last:border-0">
                          <td className="py-1.5 pr-3">
                            {c.category}
                            <span className="block text-xs text-muted-foreground">
                              {c.kind === "disbursement" ? "Recoverable disbursement" : c.kind === "shipment" ? "Shipment cost" : "Operating"}
                            </span>
                          </td>
                          <td className="py-1.5 pr-3 text-xs text-muted-foreground">{n(c.count)}</td>
                          <td className="tabular py-1.5 text-right">{ghs(c.total_base)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </Section>
          </div>

          <Section id="finance-recent" title="Recent financial transactions" description="The latest issued invoices, client payments, expenses and supplier payments (all periods).">
            {d.recent.length === 0 ? (
              <Empty>No financial transactions yet.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-sm" aria-label="Recent financial transactions">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pr-3 font-medium">When</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Type</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Number</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Party / description</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Amount</th>
                      <th scope="col" className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.recent.map((r) => {
                      const kind = RECENT_KIND[r.kind] ?? { label: r.kind, href: () => null };
                      const href = kind.href(r.id);
                      const reversed = r.status === "reversed" || r.status === "voided";
                      return (
                        <tr key={`${r.kind}-${r.id}`} className="border-b last:border-0" data-testid="recent-transaction">
                          <td className="tabular py-2 pr-3 whitespace-nowrap text-muted-foreground">{dtFmt.format(new Date(r.at))}</td>
                          <td className="py-2 pr-3 whitespace-nowrap">{kind.label}</td>
                          <td className="tabular py-2 pr-3">
                            {href ? (
                              <Link href={href} className="font-medium text-primary hover:underline">
                                {r.number}
                              </Link>
                            ) : (
                              r.number
                            )}
                          </td>
                          <td className="max-w-56 truncate py-2 pr-3">{r.party}</td>
                          <td className={`tabular py-2 pr-3 text-right ${reversed ? "text-muted-foreground line-through" : ""}`}>{inCur(r.amount, r.currency)}</td>
                          <td className="py-2">
                            <StatusBadge tone={reversed ? "neutral" : "success"} label={r.status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
