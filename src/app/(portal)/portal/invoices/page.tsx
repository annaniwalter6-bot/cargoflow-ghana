import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileText, Search } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { todayGh } from "@/features/dashboard/metrics";
import { currencyOf, money } from "@/features/invoices/components/invoice-document";
import {
  PORTAL_STATUS_FILTERS,
  PORTAL_STATUS_FILTER_LABELS,
  filterPortalInvoices,
  parsePortalInvoiceFilters,
  portalPaymentStatus,
} from "@/features/portal/invoice-filters";
import { listPortalInvoices } from "@/features/portal/invoices";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoices" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dFmt.format(new Date(`${d}T00:00:00Z`)) : "—");
const fieldClass =
  "h-9 rounded-md border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30";

export default async function PortalInvoicesPage({ searchParams }: Props) {
  await requireClient();
  const db = await createClient();
  const f = parsePortalInvoiceFilters(await searchParams);
  const today = todayGh();
  // Only the signed-in client's issued invoices, from the client-safe database function.
  const { rows, error } = await listPortalInvoices(db);
  const visible = filterPortalInvoices(rows, f, today);
  const accounts = [...new Map(rows.map((r) => [r.client_id, r.client_name])).entries()];
  const filtered = Boolean(f.q || f.status || f.from || f.to || f.account);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Client portal" title="Invoices" description="Invoices issued to you, with what has been paid and what is outstanding." />

      <form method="get" role="search" className="flex flex-col gap-2 rounded-lg border bg-card p-3 shadow-surface lg:flex-row lg:flex-wrap lg:items-end">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground lg:w-64">
          Search
          <span className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden="true" />
            <Input name="q" type="search" defaultValue={f.q} maxLength={100} placeholder="Invoice no. or shipment ref." className="h-9 pl-8" />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Status
          <select name="status" defaultValue={f.status} className={fieldClass}>
            <option value="">All</option>
            {PORTAL_STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {PORTAL_STATUS_FILTER_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Issued from
          <Input name="from" type="date" defaultValue={f.from} className="h-9" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Issued to
          <Input name="to" type="date" defaultValue={f.to} className="h-9" />
        </label>
        {accounts.length > 1 && (
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Account
            <select name="account" defaultValue={f.account} className={fieldClass}>
              <option value="">All accounts</option>
              {accounts.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex gap-2">
          <Button type="submit" className="h-9">
            Apply
          </Button>
          {filtered && (
            <Button asChild variant="ghost" className="h-9">
              <Link href="/portal/invoices">Clear</Link>
            </Button>
          )}
        </div>
      </form>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Your invoices could not be loaded. Please try again later.
        </p>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={filtered ? "No invoices match these filters" : "No invoices yet"}
          description={filtered ? "Try different filters or clear them." : "Invoices issued to you will appear here."}
        />
      ) : (
        <ul className="grid gap-3" aria-label="Your invoices">
          {visible.map((inv) => {
            const st = portalPaymentStatus(inv, today);
            const cur = currencyOf(inv.currency);
            return (
              <li key={inv.id} className="rounded-lg border bg-card p-4 shadow-surface" data-testid="portal-invoice">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/portal/invoices/${inv.id}`} className="tabular font-semibold text-primary hover:underline">
                    {inv.invoice_number}
                  </Link>
                  <StatusBadge tone={st.tone} label={st.label} data-testid="portal-invoice-status" />
                  {inv.shipment_reference && <span className="tabular text-sm text-muted-foreground">Shipment {inv.shipment_reference}</span>}
                  <a
                    href={`/api/portal/invoices/${inv.id}/pdf`}
                    download
                    className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                    aria-label={`Download ${inv.invoice_number} as PDF`}
                  >
                    <Download className="size-4" aria-hidden="true" />
                    PDF
                  </a>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                  <div>
                    <dt className="text-xs text-muted-foreground">Issued</dt>
                    <dd className="tabular">{fmt(inv.issue_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Due</dt>
                    <dd className={st.label === "Overdue" ? "tabular font-medium text-danger" : "tabular"}>{fmt(inv.due_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Total</dt>
                    <dd className="tabular">{money(inv.total, cur)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Paid</dt>
                    <dd className="tabular">{money(inv.amount_paid, cur)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Outstanding</dt>
                    <dd className="tabular font-semibold" data-testid="portal-invoice-balance">
                      {inv.status === "voided" ? "— (voided)" : money(inv.balance_due, cur)}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
