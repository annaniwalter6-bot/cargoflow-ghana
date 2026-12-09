import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Wallet } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { currencyOf, money } from "@/features/invoices/components/invoice-document";
import { PaymentFilters } from "@/features/payments/components/payment-filters";
import { paymentMethodLabel, paymentStatusLabel, paymentStatusTone } from "@/features/payments/constants";
import { PAYMENTS_PAGE_SIZE, parsePaymentListParams, paymentListHref, type PaymentSortKey } from "@/features/payments/schemas";
import { clientOptions } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Client payments" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = {
  id: string;
  receipt_number: string;
  received_on: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  status: string;
  clients: { name: string } | null;
  payment_allocations: { amount: number; reversed_at: string | null; invoices: { invoice_number: string | null } | null }[];
};

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string) => dateFmt.format(new Date(`${d}T00:00:00Z`));

const columns: DataTableColumn<Row>[] = [
  {
    key: "receipt_number",
    header: "Receipt",
    sortable: true,
    cell: (p) => (
      <Link href={`/payments/${p.id}`} className="tabular font-medium whitespace-nowrap text-primary hover:underline">
        {p.receipt_number}
      </Link>
    ),
  },
  { key: "received_on", header: "Received", sortable: true, className: "tabular whitespace-nowrap", cell: (p) => fmtDate(p.received_on) },
  { key: "client", header: "Client", className: "max-w-56 truncate", cell: (p) => p.clients?.name ?? "—" },
  {
    key: "method",
    header: "Method",
    headerClassName: "hidden md:table-cell",
    className: "hidden whitespace-nowrap md:table-cell",
    cell: (p) => (
      <>
        {paymentMethodLabel(p.method)}
        {p.reference && <span className="block max-w-40 truncate text-xs text-muted-foreground">{p.reference}</span>}
      </>
    ),
  },
  {
    key: "invoices",
    header: "Applied to",
    headerClassName: "hidden lg:table-cell",
    className: "tabular hidden max-w-56 truncate text-muted-foreground lg:table-cell",
    cell: (p) => {
      const numbers = p.payment_allocations.map((a) => a.invoices?.invoice_number).filter(Boolean);
      return numbers.length ? numbers.join(", ") : "Client credit";
    },
  },
  { key: "amount", header: "Amount", sortable: true, align: "right", className: "tabular whitespace-nowrap font-medium", cell: (p) => money(p.amount, currencyOf(p.currency)) },
  { key: "status", header: "Status", cell: (p) => <StatusBadge tone={paymentStatusTone(p.status)} label={paymentStatusLabel(p.status)} /> },
];

export default async function PaymentsPage({ searchParams }: Props) {
  const guard = await checkPermission("finance.view");
  if (!guard.allowed) return <AccessDenied title="Client payments" />;
  const { ctx } = guard;
  const p = parsePaymentListParams(await searchParams);
  const canRecord = hasPermission(ctx.permissions, "finance.manage");
  const db = await createClient();

  // Search: receipt number, transaction reference or client name/code (q is sanitised).
  let searchFilter: string | null = null;
  if (p.q) {
    const like = `%${p.q}%`;
    const { data: cs } = await db.from("clients").select("id").eq("company_id", ctx.company.id).or(`name.ilike.${like},client_code.ilike.${like}`).limit(200);
    const parts = [`receipt_number.ilike.${like}`, `reference.ilike.${like}`];
    if (cs?.length) parts.push(`client_id.in.(${cs.map((c) => c.id).join(",")})`);
    searchFilter = parts.join(",");
  }

  const from = (p.page - 1) * PAYMENTS_PAGE_SIZE;
  let query = db
    .from("client_payments")
    .select("id, receipt_number, received_on, amount, currency, method, reference, status, clients(name), payment_allocations(amount, reversed_at, invoices(invoice_number))", {
      count: "exact",
    })
    .eq("company_id", ctx.company.id);
  if (searchFilter) query = query.or(searchFilter);
  if (p.clientId) query = query.eq("client_id", p.clientId);
  if (p.method) query = query.eq("method", p.method);
  if (p.status) query = query.eq("status", p.status);
  if (p.from) query = query.gte("received_on", p.from);
  if (p.to) query = query.lte("received_on", p.to);

  const [{ data, count, error }, clients] = await Promise.all([
    query
      .order(p.sort, { ascending: p.dir === "asc" })
      .order("receipt_number", { ascending: p.dir === "asc" })
      .range(from, from + PAYMENTS_PAGE_SIZE - 1),
    clientOptions(db, ctx.company.id, p.clientId),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAYMENTS_PAGE_SIZE));
  const filtered = Boolean(p.q || p.clientId || p.method || p.status || p.from || p.to);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Client payments"
        description="Money received from clients, the invoices it settled and any credit left on account. Payments are reversed, never deleted."
        actions={
          canRecord ? (
            <Button asChild className="h-9">
              <Link href="/payments/new">
                <Plus className="size-4" aria-hidden="true" />
                Record payment
              </Link>
            </Button>
          ) : undefined
        }
      />
      <PaymentFilters key={JSON.stringify(p)} params={p} clients={clients} />
      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Payments could not be loaded. Please try again.
        </p>
      ) : (
        <>
          <DataTable
            caption="Client payments"
            columns={columns}
            rows={rows}
            getRowKey={(r) => r.id}
            sort={{ key: p.sort, direction: p.dir }}
            sortHref={(key, dir) => paymentListHref({ ...p, sort: key as PaymentSortKey, dir, page: 1 })}
            empty={
              <EmptyState
                icon={Wallet}
                title={filtered ? "No payments match these filters" : "No payments recorded yet"}
                description={filtered ? "Try different filters or clear them." : "Record money received from a client and apply it to their issued invoices."}
                action={
                  !filtered && canRecord ? (
                    <Button asChild className="h-9">
                      <Link href="/payments/new">
                        <Plus className="size-4" aria-hidden="true" />
                        Record payment
                      </Link>
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {total > 0 && (
            <nav aria-label="Pagination" className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
              <p className="tabular">
                {from + 1}–{Math.min(from + rows.length, total)} of {total}
              </p>
              <div className="flex gap-2">
                {p.page > 1 && (
                  <Button asChild variant="outline" className="h-8">
                    <Link href={paymentListHref({ ...p, page: p.page - 1 })}>Previous</Link>
                  </Button>
                )}
                {p.page < lastPage && (
                  <Button asChild variant="outline" className="h-8">
                    <Link href={paymentListHref({ ...p, page: p.page + 1 })}>Next</Link>
                  </Button>
                )}
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
