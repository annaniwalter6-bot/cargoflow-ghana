import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Users } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "System Administration" };

type MemberRow = {
  id: string;
  status: string;
  created_at: string;
  name: string;
  email: string;
  roleName: string;
  isSelf: boolean;
};

type RoleRow = {
  key: string;
  name: string;
  description: string;
  can_hold_financial: boolean;
  permissionCount: number;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Accra" });

const MEMBER_COLUMNS: DataTableColumn<MemberRow>[] = [
  {
    key: "name",
    header: "Name",
    cell: (m) => (
      <div className="leading-tight">
        <p className="font-medium">
          {m.name || "—"}
          {m.isSelf && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
        </p>
        <p className="text-[0.8125rem] text-muted-foreground">{m.email}</p>
      </div>
    ),
  },
  { key: "role", header: "Role", cell: (m) => m.roleName },
  {
    key: "status",
    header: "Status",
    cell: (m) => <StatusBadge tone={m.status === "active" ? "success" : "warning"} label={m.status === "active" ? "Active" : "Suspended"} />,
  },
  {
    key: "created_at",
    header: "Member since",
    headerClassName: "hidden md:table-cell",
    className: "hidden md:table-cell tabular text-muted-foreground",
    cell: (m) => dateFormat.format(new Date(m.created_at)),
  },
];

const ROLE_COLUMNS: DataTableColumn<RoleRow>[] = [
  {
    key: "name",
    header: "Role",
    cell: (r) => (
      <div className="leading-tight">
        <p className="font-medium">{r.name}</p>
        <p className="text-[0.8125rem] text-muted-foreground">{r.description}</p>
      </div>
    ),
  },
  {
    key: "financial",
    header: "Financial access",
    cell: (r) => (r.can_hold_financial ? <StatusBadge tone="info" label="Eligible" /> : <StatusBadge tone="neutral" label="Never" />),
  },
  { key: "permissions", header: "Permissions", align: "right", cell: (r) => r.permissionCount },
];

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value || <span className="text-muted-foreground">Not set</span>}</dd>
    </div>
  );
}

export default async function AdminPage() {
  const guard = await checkPermission("members.view", "settings.view");
  if (!guard.allowed) return <AccessDenied title="System Administration" />;
  const { ctx } = guard;
  const canViewMembers = hasPermission(ctx.permissions, "members.view");

  const supabase = await createClient();

  const [companyResult, membersResult, rolesResult] = await Promise.all([
    supabase
      .from("companies")
      .select("name, legal_name, tin, email, phone, address, base_currency")
      .eq("id", ctx.company.id)
      .maybeSingle(),
    canViewMembers
      ? supabase
          .from("company_members")
          .select("id, user_id, status, created_at, roles(name, sort_order), profiles!company_members_user_id_fkey(full_name, email)")
          .eq("company_id", ctx.company.id)
          .order("created_at", { ascending: true })
      : Promise.resolve(null),
    supabase
      .from("roles")
      .select("key, name, description, can_hold_financial, sort_order, role_permissions(count)")
      .eq("is_client", false)
      .order("sort_order", { ascending: true }),
  ]);

  const company = companyResult.data;

  const members: MemberRow[] = (membersResult?.data ?? []).map((m) => ({
    id: m.id,
    status: m.status,
    created_at: m.created_at,
    name: m.profiles?.full_name ?? "",
    email: m.profiles?.email ?? "",
    roleName: m.roles?.name ?? "—",
    isSelf: m.user_id === ctx.userId,
  }));

  const roles: RoleRow[] = (rolesResult.data ?? []).map((r) => ({
    key: r.key,
    name: r.name,
    description: r.description,
    can_hold_financial: r.can_hold_financial,
    permissionCount: r.role_permissions[0]?.count ?? 0,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="System Administration"
        description="Company profile, staff members and the role catalogue. Read-only in this release; inviting staff and editing roles arrive in a later update."
        actions={
          hasPermission(ctx.permissions, "workflows.manage") ? (
            <Button asChild variant="outline" className="h-9">
              <Link href="/admin/workflows">Milestone workflows</Link>
            </Button>
          ) : undefined
        }
      />

      <Card className="shadow-surface">
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <Building2 className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="text-sm">Company</CardTitle>
          </div>
          <CardDescription>Details used on documents and invoices.</CardDescription>
        </CardHeader>
        <CardContent>
          {company ? (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Detail label="Trading name" value={company.name} />
              <Detail label="Legal name" value={company.legal_name} />
              <Detail label="TIN" value={company.tin} />
              <Detail label="Email" value={company.email} />
              <Detail label="Phone" value={company.phone} />
              <Detail label="Base currency" value={company.base_currency} />
              <Detail label="Address" value={company.address} />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Company details could not be loaded.</p>
          )}
        </CardContent>
      </Card>

      {canViewMembers && (
        <section aria-labelledby="members-heading" className="space-y-3">
          <h2 id="members-heading" className="text-sm font-semibold">
            Team members
          </h2>
          <DataTable
            caption="Team members"
            columns={MEMBER_COLUMNS}
            rows={members}
            getRowKey={(m) => m.id}
            empty={<EmptyState icon={Users} title="No team members found" />}
          />
        </section>
      )}

      <section aria-labelledby="roles-heading" className="space-y-3">
        <h2 id="roles-heading" className="text-sm font-semibold">
          Staff roles
        </h2>
        <DataTable
          caption="Staff roles"
          columns={ROLE_COLUMNS}
          rows={roles}
          getRowKey={(r) => r.key}
          empty={<EmptyState icon={Users} title="No roles found" />}
        />
      </section>
    </div>
  );
}
