import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { CompanyStatusControls } from "@/features/accounts/components/account-forms";
import { COMPANY_STATUS_LABELS, COMPANY_STATUS_TONES } from "@/features/accounts/schemas";
import { isPlatformAdmin } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Companies · Platform" };

type Row = {
  id: string;
  name: string;
  status: string;
  status_reason: string | null;
  created_at: string;
  creator_email: string | null;
  creator_name: string | null;
  phone: string | null;
  staff_count: number;
  client_count: number;
  shipment_count: number;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Accra" });

const COLUMNS: DataTableColumn<Row>[] = [
  {
    key: "name",
    header: "Company",
    cell: (c) => (
      <div className="leading-tight">
        <p className="font-medium">{c.name}</p>
        <p className="text-[0.8125rem] text-muted-foreground">
          {[c.creator_name, c.creator_email, c.phone].filter(Boolean).join(" · ") || "—"}
        </p>
      </div>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (c) => (
      <div className="space-y-0.5">
        <StatusBadge
          tone={COMPANY_STATUS_TONES[c.status as keyof typeof COMPANY_STATUS_TONES] ?? "neutral"}
          label={COMPANY_STATUS_LABELS[c.status] ?? c.status}
        />
        {c.status === "suspended" && c.status_reason && <p className="text-xs text-muted-foreground">{c.status_reason}</p>}
      </div>
    ),
  },
  {
    key: "usage",
    header: "Staff · clients · shipments",
    headerClassName: "hidden md:table-cell",
    className: "hidden md:table-cell tabular text-muted-foreground",
    cell: (c) => `${c.staff_count} · ${c.client_count} · ${c.shipment_count}`,
  },
  {
    key: "created_at",
    header: "Signed up",
    headerClassName: "hidden sm:table-cell",
    className: "hidden sm:table-cell tabular text-muted-foreground",
    cell: (c) => dateFormat.format(new Date(c.created_at)),
  },
  {
    key: "actions",
    header: <span className="sr-only">Actions</span>,
    align: "right",
    cell: (c) => <CompanyStatusControls companyId={c.id} companyName={c.name} status={c.status} />,
  },
];

export default async function PlatformCompaniesPage() {
  if (!(await isPlatformAdmin())) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_companies");
  const rows: Row[] = (data ?? []).map((c) => ({ ...c, staff_count: Number(c.staff_count), client_count: Number(c.client_count), shipment_count: Number(c.shipment_count) }));
  const pending = rows.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="Companies"
        description={
          pending > 0
            ? `${pending} ${pending === 1 ? "company is" : "companies are"} waiting for approval.`
            : "Every company workspace on CargoFlow. New sign-ups appear here for approval."
        }
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          Companies could not be loaded.
        </p>
      ) : (
        <DataTable
          caption="Companies"
          columns={COLUMNS}
          rows={rows}
          getRowKey={(r) => r.id}
          empty={<EmptyState icon={Building2} title="No companies yet" />}
        />
      )}
    </div>
  );
}
