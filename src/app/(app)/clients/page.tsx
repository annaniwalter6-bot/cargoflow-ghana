import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Users } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { SearchFilterBar } from "@/components/data/search-filter-bar";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  CLIENT_TYPE_LABELS,
  CLIENTS_PAGE_SIZE,
  clientListHref,
  parseClientListParams,
  type ClientSortKey,
  type ClientType,
} from "@/features/clients/schemas";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clients" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type ClientRow = {
  id: string;
  client_code: string | null;
  name: string;
  client_type: string;
  email: string | null;
  phone: string | null;
  status: string;
  created_at: string;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Accra" });

const COLUMNS: DataTableColumn<ClientRow>[] = [
  {
    key: "name",
    header: "Client",
    sortable: true,
    cell: (c) => (
      <Link href={`/clients/${c.id}`} className="font-medium text-primary hover:underline">
        {c.name}
      </Link>
    ),
  },
  {
    key: "client_code",
    header: "Code",
    sortable: true,
    cell: (c) => (c.client_code ? <span className="tabular">{c.client_code}</span> : <span className="text-muted-foreground">—</span>),
  },
  {
    key: "client_type",
    header: "Type",
    cell: (c) => CLIENT_TYPE_LABELS[c.client_type as ClientType] ?? c.client_type,
  },
  {
    key: "contact",
    header: "Contact",
    headerClassName: "hidden md:table-cell",
    className: "hidden md:table-cell",
    cell: (c) =>
      c.email || c.phone ? (
        <div className="min-w-0 text-[0.8125rem] leading-tight">
          {c.email && <p className="truncate">{c.email}</p>}
          {c.phone && <p className="tabular text-muted-foreground">{c.phone}</p>}
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "status",
    header: "Status",
    cell: (c) => <StatusBadge tone={c.status === "active" ? "success" : "neutral"} label={c.status === "active" ? "Active" : "Inactive"} />,
  },
  {
    key: "created_at",
    header: "Added",
    sortable: true,
    headerClassName: "hidden lg:table-cell",
    className: "hidden lg:table-cell tabular text-muted-foreground",
    cell: (c) => dateFormat.format(new Date(c.created_at)),
  },
];

export default async function ClientsPage({ searchParams }: Props) {
  const guard = await checkPermission("clients.view");
  if (!guard.allowed) return <AccessDenied title="Clients" />;
  const { ctx } = guard;

  const rawParams = await searchParams;
  const params = parseClientListParams(rawParams);
  const created = rawParams.created === "1";
  const canCreate = hasPermission(ctx.permissions, "clients.create");

  const supabase = await createClient();
  const from = (params.page - 1) * CLIENTS_PAGE_SIZE;
  let query = supabase
    .from("clients")
    .select("id, client_code, name, client_type, email, phone, status, created_at", { count: "exact" })
    // RLS already restricts rows to companies where the user holds clients.view;
    // this scopes to the active workspace.
    .eq("company_id", ctx.company.id);
  if (params.q) {
    // `q` is sanitised (no PostgREST/LIKE metacharacters) by parseClientListParams.
    query = query.or(`name.ilike.%${params.q}%,client_code.ilike.%${params.q}%`);
  }
  if (params.status) query = query.eq("status", params.status);
  const { data, count, error } = await query
    .order(params.sort, { ascending: params.direction === "asc", nullsFirst: false })
    .order("id", { ascending: true })
    .range(from, from + CLIENTS_PAGE_SIZE - 1);

  const rows: ClientRow[] = data ?? [];
  const total = count ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / CLIENTS_PAGE_SIZE));
  const filtered = Boolean(params.q || params.status);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Clients"
        description="Importers and exporters your company handles shipments for."
        actions={
          canCreate ? (
            <Button asChild className="h-9">
              <Link href="/clients/new">
                <Plus className="size-4" aria-hidden="true" />
                New client
              </Link>
            </Button>
          ) : undefined
        }
      />

      {created && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          Client created.
        </p>
      )}

      <SearchFilterBar
        key={`${params.q}|${params.status}`}
        q={params.q}
        status={params.status}
        searchPlaceholder="Search by name or code"
        statusOptions={[
          { value: "", label: "All statuses" },
          { value: "active", label: "Active" },
          { value: "inactive", label: "Inactive" },
        ]}
      />

      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Clients could not be loaded. Please try again.
        </p>
      ) : (
        <>
          <DataTable
            caption="Clients"
            columns={COLUMNS}
            rows={rows}
            getRowKey={(c) => c.id}
            sort={{ key: params.sort, direction: params.direction }}
            sortHref={(key, direction) => clientListHref({ ...params, sort: key as ClientSortKey, direction, page: 1 })}
            empty={
              <EmptyState
                icon={Users}
                title={filtered ? "No clients match these filters" : "No clients yet"}
                description={
                  filtered
                    ? "Try a different search term or status."
                    : canCreate
                      ? "Add your first client to start recording their shipments."
                      : "Clients added by your colleagues will appear here."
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
                {params.page > 1 && (
                  <Button asChild variant="outline" className="h-8">
                    <Link href={clientListHref({ ...params, page: params.page - 1 })}>Previous</Link>
                  </Button>
                )}
                {params.page < lastPage && (
                  <Button asChild variant="outline" className="h-8">
                    <Link href={clientListHref({ ...params, page: params.page + 1 })}>Next</Link>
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
