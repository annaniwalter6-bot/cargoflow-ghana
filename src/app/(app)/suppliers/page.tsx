import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, Factory, HandCoins, Users } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { KpiCard } from "@/components/data/kpi-card";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { money } from "@/features/expenses/components/expense-list";
import { sanitizeSearch } from "@/features/shipments/schemas";
import { SupplierForm } from "@/features/suppliers/components/supplier-forms";
import { supplierTypeLabel } from "@/features/suppliers/constants";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Suppliers" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dFmt.format(new Date(`${d}T00:00:00Z`)) : "—");
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function SuppliersPage({ searchParams }: Props) {
  const guard = await checkPermission("finance.view");
  if (!guard.allowed) return <AccessDenied title="Suppliers" />;
  const { ctx } = guard;
  const sp = await searchParams;
  const q = sanitizeSearch(first(sp.q)).toLowerCase();
  const view = first(sp.view) === "all" ? "all" : first(sp.view) === "owed" ? "owed" : "active";
  const canManage = hasPermission(ctx.permissions, "finance.manage");
  const db = await createClient();
  const { data, error } = await db.rpc("supplier_balances", { p_company_id: ctx.company.id });
  const all = data ?? [];
  const rows = all
    .filter((s) => (view === "all" ? true : view === "owed" ? Number(s.owed_base) > 0 : s.is_active))
    .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.phone ?? "").includes(q) || (s.email ?? "").toLowerCase().includes(q));
  const owed = all.reduce((t, s) => t + Math.max(0, Number(s.owed_base)), 0);
  const overdue = all.reduce((t, s) => t + Number(s.overdue_base), 0);
  const withBalance = all.filter((s) => Number(s.owed_base) > 0).length;

  const tabs = [
    { key: "active", label: "Active" },
    { key: "owed", label: "We owe" },
    { key: "all", label: "All" },
  ] as const;
  const href = (v: string) => `/suppliers?${new URLSearchParams({ ...(v !== "active" ? { view: v } : {}), ...(q ? { q } : {}) }).toString()}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Suppliers"
        description="Shipping lines, hauliers, terminals and agents you pay. Bills are expenses owed to a supplier; payments reduce what you owe."
        actions={
          <Link href="/finance" className="text-sm font-medium text-primary hover:underline">
            Expenses
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard title="Owed to suppliers" icon={HandCoins} financial value={money(owed, "GHS")} caption="From the ledger, GHS at recorded rates" />
        <KpiCard title="Overdue" icon={AlarmClock} financial value={money(overdue, "GHS")} caption="Bills past their due date and not yet covered" />
        <KpiCard title="Suppliers with a balance" icon={Users} value={String(withBalance)} caption={`${all.length} supplier${all.length === 1 ? "" : "s"} in total`} />
      </div>

      {canManage && (
        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Add a supplier</CardTitle>
            <CardDescription>Suppliers are also added automatically when you type a new name on an expense.</CardDescription>
          </CardHeader>
          <CardContent>
            <SupplierForm />
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Supplier view" className="flex gap-1">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={href(t.key)}
              aria-current={view === t.key ? "page" : undefined}
              className={cn("rounded-md px-2.5 py-1 text-sm", view === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form action="/suppliers" className="ml-auto flex gap-2" role="search">
          {view !== "active" && <input type="hidden" name="view" value={view} />}
          <label htmlFor="sup-q" className="sr-only">
            Search suppliers
          </label>
          <input
            id="sup-q"
            name="q"
            defaultValue={q}
            placeholder="Name, phone or email"
            className="h-9 w-60 rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
          />
          <button type="submit" className="h-9 rounded-md border bg-card px-3 text-sm font-medium hover:bg-muted">
            Search
          </button>
        </form>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Supplier balances could not be loaded. Please try again.
        </p>
      ) : rows.length === 0 ? (
        <EmptyState icon={Factory} title="No suppliers here" description={q ? "No supplier matches your search." : "Add a supplier above, or record an expense owed to a new supplier."} />
      ) : (
        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="w-full min-w-[44rem] text-sm" aria-label="Suppliers">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Supplier</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Owed</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Overdue</th>
                <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Oldest unpaid due</th>
                <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Last payment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.supplier_id} className="border-b last:border-0" data-testid="supplier-row">
                  <td className="px-3 py-2">
                    <Link href={`/suppliers/${s.supplier_id}`} className="font-medium text-primary hover:underline">
                      {s.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {supplierTypeLabel(s.supplier_type)}
                      {s.payment_terms_days ? ` · ${s.payment_terms_days} days` : ""}
                      {s.phone ? ` · ${s.phone}` : ""}
                    </p>
                    {!s.is_active && <StatusBadge tone="neutral" label="Inactive" />}
                  </td>
                  <td className="tabular px-3 py-2 text-right font-medium">{money(s.owed_base, "GHS")}</td>
                  <td className={cn("tabular px-3 py-2 text-right", Number(s.overdue_base) > 0 ? "font-medium text-danger" : "text-muted-foreground")}>
                    {Number(s.overdue_base) > 0 ? money(s.overdue_base, "GHS") : "—"}
                  </td>
                  <td className="tabular hidden px-3 py-2 md:table-cell">{fmt(s.oldest_unpaid_due)}</td>
                  <td className="tabular hidden px-3 py-2 md:table-cell">{fmt(s.last_payment_on)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
