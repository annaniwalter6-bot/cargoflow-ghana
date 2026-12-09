import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Plus, ReceiptText } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { todayGh } from "@/features/dashboard/metrics";
import { currencyOf, money } from "@/features/invoices/components/invoice-document";
import { InvoiceFilters } from "@/features/invoices/components/invoice-filters";
import { invoiceDisplayNumber, invoiceStatusLabel, invoiceStatusTone } from "@/features/invoices/constants";
import {
  DATE_BASIS_COLUMN,
  INVOICES_PAGE_SIZE,
  endOfDayIso,
  invoiceListHref,
  parseInvoiceListParams,
  type InvoiceSortKey,
} from "@/features/invoices/schemas";
import { clientOptions } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoices" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = {
  id: string;
  invoice_number: string | null;
  status: string;
  currency: string;
  issue_date: string | null;
  due_date: string | null;
  total: number;
  amount_paid: number;
  balance_due: number | null;
  created_at: string;
  clients: { name: string } | null;
  shipments: { reference: string } | null;
};

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "—");
const OPEN_STATUSES = new Set(["issued", "partially_paid"]);

function columns(today: string): DataTableColumn<Row>[] {
  return [
    {
      key: "invoice_number",
      header: "Invoice",
      sortable: true,
      cell: (i) => (
        <Link href={`/invoices/${i.id}`} className="tabular font-medium whitespace-nowrap text-primary hover:underline">
          {invoiceDisplayNumber(i)}
        </Link>
      ),
    },
    { key: "client", header: "Client", className: "max-w-56 truncate", cell: (i) => i.clients?.name ?? "—" },
    {
      key: "shipment",
      header: "Shipment",
      headerClassName: "hidden md:table-cell",
      className: "tabular hidden whitespace-nowrap md:table-cell",
      cell: (i) => i.shipments?.reference ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: "issue_date",
      header: "Issued",
      sortable: true,
      headerClassName: "hidden lg:table-cell",
      className: "tabular hidden whitespace-nowrap lg:table-cell",
      cell: (i) => fmtDate(i.issue_date),
    },
    {
      key: "due_date",
      header: "Due",
      sortable: true,
      className: "tabular whitespace-nowrap",
      cell: (i) => {
        const overdue = Boolean(i.due_date && i.due_date < today && OPEN_STATUSES.has(i.status) && Number(i.balance_due ?? 0) > 0);
        return (
          <span className={overdue ? "font-medium text-danger" : undefined}>
            {fmtDate(i.due_date)}
            {overdue && <span className="sr-only"> (overdue)</span>}
          </span>
        );
      },
    },
    { key: "total", header: "Total", sortable: true, align: "right", className: "tabular whitespace-nowrap", cell: (i) => money(i.total, currencyOf(i.currency)) },
    {
      key: "amount_paid",
      header: "Paid",
      align: "right",
      headerClassName: "hidden xl:table-cell",
      className: "tabular hidden whitespace-nowrap xl:table-cell",
      cell: (i) => money(i.amount_paid, currencyOf(i.currency)),
    },
    {
      key: "balance_due",
      header: "Balance",
      sortable: true,
      align: "right",
      headerClassName: "hidden sm:table-cell",
      className: "tabular hidden whitespace-nowrap font-medium sm:table-cell",
      cell: (i) => money(i.balance_due, currencyOf(i.currency)),
    },
    {
      key: "status",
      header: "Status",
      cell: (i) => <StatusBadge tone={invoiceStatusTone(i.status)} label={invoiceStatusLabel(i.status)} />,
    },
  ];
}

export default async function InvoicesPage({ searchParams }: Props) {
  const guard = await checkPermission("invoices.view");
  if (!guard.allowed) return <AccessDenied title="Invoices" />;
  const { ctx } = guard;
  const p = parseInvoiceListParams(await searchParams);
  const canDraft = hasPermission(ctx.permissions, "invoices.draft");
  const db = await createClient();

  // Free-text search covers the invoice number, the client (name/code) and the shipment reference.
  // `q` is sanitised (no PostgREST/LIKE metacharacters) by parseInvoiceListParams.
  let searchFilter: string | null = null;
  if (p.q) {
    const like = `%${p.q}%`;
    const [{ data: cs }, { data: ss }] = await Promise.all([
      db.from("clients").select("id").eq("company_id", ctx.company.id).or(`name.ilike.${like},client_code.ilike.${like}`).limit(200),
      db.from("shipments").select("id").eq("company_id", ctx.company.id).ilike("reference", like).limit(200),
    ]);
    const parts = [`invoice_number.ilike.${like}`];
    if (cs?.length) parts.push(`client_id.in.(${cs.map((c) => c.id).join(",")})`);
    if (ss?.length) parts.push(`shipment_id.in.(${ss.map((s) => s.id).join(",")})`);
    searchFilter = parts.join(",");
  }

  const from = (p.page - 1) * INVOICES_PAGE_SIZE;
  let query = db
    .from("invoices")
    .select("id, invoice_number, status, currency, issue_date, due_date, total, amount_paid, balance_due, created_at, clients(name), shipments(reference)", {
      count: "exact",
    })
    .eq("company_id", ctx.company.id);
  if (searchFilter) query = query.or(searchFilter);
  if (p.status) query = query.eq("status", p.status);
  if (p.clientId) query = query.eq("client_id", p.clientId);
  const dateColumn = DATE_BASIS_COLUMN[p.basis];
  if (p.from) query = query.gte(dateColumn, dateColumn === "created_at" ? `${p.from}T00:00:00Z` : p.from);
  if (p.to) query = query.lte(dateColumn, dateColumn === "created_at" ? endOfDayIso(p.to) : p.to);

  const [{ data, count, error }, clients, { count: awaiting }] = await Promise.all([
    query
      .order(p.sort, { ascending: p.dir === "asc", nullsFirst: false })
      .order("id")
      .range(from, from + INVOICES_PAGE_SIZE - 1),
    clientOptions(db, ctx.company.id, p.clientId),
    db.from("invoices").select("id", { count: "exact", head: true }).eq("company_id", ctx.company.id).in("status", ["pending_approval", "approved"]),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / INVOICES_PAGE_SIZE));
  const filtered = Boolean(p.q || p.status || p.clientId || p.from || p.to);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Invoices"
        description="Client invoices and their balances. Drafts get an invoice number only when they are issued."
        actions={
          <>
            <Button asChild variant="outline" className="h-9">
              <Link href="/invoices/approvals">
                <ClipboardCheck className="size-4" aria-hidden="true" />
                Approvals
                {Boolean(awaiting) && (
                  <span className="tabular rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning" data-testid="approvals-count">
                    {awaiting}
                  </span>
                )}
              </Link>
            </Button>
            {canDraft && (
              <Button asChild className="h-9">
                <Link href="/invoices/new">
                  <Plus className="size-4" aria-hidden="true" />
                  New invoice
                </Link>
              </Button>
            )}
          </>
        }
      />

      <InvoiceFilters key={JSON.stringify(p)} params={p} clients={clients} />

      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Invoices could not be loaded. Please try again.
        </p>
      ) : (
        <>
          <DataTable
            caption="Invoices"
            columns={columns(todayGh())}
            rows={rows}
            getRowKey={(i) => i.id}
            sort={{ key: p.sort, direction: p.dir }}
            sortHref={(key, dir) => invoiceListHref({ ...p, sort: key as InvoiceSortKey, dir, page: 1 })}
            empty={
              <EmptyState
                icon={ReceiptText}
                title={filtered ? "No invoices match these filters" : "No invoices yet"}
                description={
                  filtered
                    ? "Try different filters or clear them."
                    : canDraft
                      ? "Create a draft invoice for a client and link it to their shipment."
                      : "Invoices drafted by the finance team will appear here."
                }
                action={
                  !filtered && canDraft ? (
                    <Button asChild className="h-9">
                      <Link href="/invoices/new">
                        <Plus className="size-4" aria-hidden="true" />
                        New invoice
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
                    <Link href={invoiceListHref({ ...p, page: p.page - 1 })}>Previous</Link>
                  </Button>
                )}
                {p.page < lastPage && (
                  <Button asChild variant="outline" className="h-8">
                    <Link href={invoiceListHref({ ...p, page: p.page + 1 })}>Next</Link>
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
