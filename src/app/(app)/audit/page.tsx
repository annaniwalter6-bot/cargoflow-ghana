import type { Metadata } from "next";
import { History } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit Log" };

const AUDIT_LIMIT = 100;

type AuditRow = {
  id: number;
  created_at: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  actorName: string;
};

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Africa/Accra",
});

/** Human-readable labels for known actions; unknown actions show their key. */
const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.password_reset": "Reset password",
  "auth.password_changed": "Changed password",
  "app.profile_updated": "Updated profile",
  "companies.insert": "Company created",
  "companies.update": "Company updated",
  "company_members.insert": "Member added",
  "company_members.update": "Member changed",
  "company_members.delete": "Member removed",
  "clients.insert": "Client created",
  "clients.update": "Client updated",
  "clients.delete": "Client deleted",
  "client_contacts.insert": "Contact added",
  "client_contacts.update": "Contact updated",
  "client_contacts.delete": "Contact removed",
  "client_portal_users.insert": "Portal access granted",
  "client_portal_users.update": "Portal access changed",
  "client_portal_users.delete": "Portal access revoked",
  "system_settings.insert": "Setting created",
  "system_settings.update": "Setting changed",
  "system_settings.delete": "Setting removed",
};

const COLUMNS: DataTableColumn<AuditRow>[] = [
  {
    key: "created_at",
    header: "When",
    className: "whitespace-nowrap tabular text-muted-foreground",
    cell: (r) => <time dateTime={r.created_at}>{timeFormat.format(new Date(r.created_at))}</time>,
  },
  { key: "actor", header: "Who", cell: (r) => r.actorName },
  {
    key: "action",
    header: "Action",
    cell: (r) => (
      <div className="leading-tight">
        <p className="font-medium">{ACTION_LABELS[r.action] ?? r.action}</p>
        <p className="font-mono text-[0.75rem] text-muted-foreground">{r.action}</p>
      </div>
    ),
  },
  {
    key: "entity",
    header: "Record",
    headerClassName: "hidden md:table-cell",
    className: "hidden md:table-cell font-mono text-[0.75rem] text-muted-foreground",
    cell: (r) => (r.entity_type ? `${r.entity_type}${r.entity_id ? ` · ${r.entity_id.slice(0, 8)}` : ""}` : "—"),
  },
];

export default async function AuditPage() {
  const guard = await checkPermission("audit.view");
  if (!guard.allowed) return <AccessDenied title="Audit Log" />;
  const { ctx } = guard;

  const supabase = await createClient();
  // RLS: rows are only visible with audit.view on their company. The table is
  // append-only (no UPDATE/DELETE for anyone), enforced by triggers.
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, created_at, action, entity_type, entity_id, actor_id")
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(AUDIT_LIMIT);

  const actorIds = [...new Set((data ?? []).map((r) => r.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] as { id: string; full_name: string; email: string }[] };
  const actorById = new Map((actors ?? []).map((a) => [a.id, a.full_name || a.email]));

  const rows: AuditRow[] = (data ?? []).map((r) => ({
    id: r.id,
    created_at: r.created_at,
    action: r.action,
    entity_type: r.entity_type,
    entity_id: r.entity_id,
    actorName: r.actor_id ? (actorById.get(r.actor_id) ?? "Former user") : "System",
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Audit Log"
        description={`The ${AUDIT_LIMIT} most recent recorded actions in ${ctx.company.name}. Entries cannot be edited or deleted.`}
      />
      {error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          The audit log could not be loaded. Please try again.
        </p>
      ) : (
        <DataTable
          caption="Audit log entries"
          columns={COLUMNS}
          rows={rows}
          getRowKey={(r) => String(r.id)}
          empty={<EmptyState icon={History} title="No audit entries yet" description="Sign-ins and changes to company records will be listed here." />}
        />
      )}
    </div>
  );
}
