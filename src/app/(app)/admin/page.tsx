import type { Metadata } from "next";
import Link from "next/link";
import { Building2, UserPlus, Users } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InviteStaffForm, MemberControls, ResendInvitationButton, RevokeInvitationButton } from "@/features/accounts/components/account-forms";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { isEmailConfigured } from "@/lib/email/resend";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "System Administration" };

type MemberRow = {
  id: string;
  status: string;
  created_at: string;
  name: string;
  email: string;
  roleName: string;
  roleKey: string;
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
  const canManageMembers = hasPermission(ctx.permissions, "members.manage");
  const emailEnabled = isEmailConfigured();

  const supabase = await createClient();

  const [companyResult, membersResult, rolesResult, invitesResult] = await Promise.all([
    supabase
      .from("companies")
      .select("name, legal_name, tin, email, phone, address, base_currency")
      .eq("id", ctx.company.id)
      .maybeSingle(),
    canViewMembers
      ? supabase
          .from("company_members")
          .select("id, user_id, status, created_at, roles(key, name, sort_order), profiles!company_members_user_id_fkey(full_name, email)")
          .eq("company_id", ctx.company.id)
          .order("created_at", { ascending: true })
      : Promise.resolve(null),
    supabase
      .from("roles")
      .select("key, name, description, can_hold_financial, sort_order, role_permissions(count)")
      .eq("is_client", false)
      .order("sort_order", { ascending: true }),
    canViewMembers
      ? supabase
          .from("company_invitations")
          .select("id, email, created_at, expires_at, roles(name)")
          .eq("company_id", ctx.company.id)
          .eq("kind", "staff")
          .is("accepted_at", null)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
      : Promise.resolve(null),
  ]);
  const invitations = invitesResult?.data ?? [];

  const company = companyResult.data;

  const members: MemberRow[] = (membersResult?.data ?? []).map((m) => ({
    id: m.id,
    status: m.status,
    created_at: m.created_at,
    name: m.profiles?.full_name ?? "",
    email: m.profiles?.email ?? "",
    roleName: m.roles?.name ?? "—",
    roleKey: m.roles?.key ?? "",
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
        description="Company profile, your team and the role catalogue."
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

      {canManageMembers && (
        <Card className="shadow-surface">
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <UserPlus className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-sm">Invite a team member</CardTitle>
            </div>
            <CardDescription>
              {emailEnabled
                ? "We email them a one-time link. They create their account from it and join with the role you choose."
                : "Create a one-time link for their email address and send it to them. They create their account from the link and join with the role you choose."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <InviteStaffForm emailEnabled={emailEnabled} />
            {invitations.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground">Waiting to be accepted</h3>
                <ul className="divide-y rounded-md border text-sm" aria-label="Pending invitations">
                  {invitations.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <span className="font-medium">{i.email}</span>
                      <span className="text-muted-foreground">
                        {i.roles?.name ?? "—"} · expires {dateFormat.format(new Date(i.expires_at))}
                      </span>
                      <span className="ml-auto">
                        <span className="flex items-center gap-1">
                          {emailEnabled && <ResendInvitationButton invitationId={i.id} email={i.email} />}
                          <RevokeInvitationButton invitationId={i.id} />
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {canViewMembers && (
        <section aria-labelledby="members-heading" className="space-y-3">
          <h2 id="members-heading" className="text-sm font-semibold">
            Team members
          </h2>
          <DataTable
            caption="Team members"
            columns={
              canManageMembers
                ? [
                    ...MEMBER_COLUMNS.filter((c) => c.key !== "role"),
                    {
                      key: "manage",
                      header: "Role and access",
                      cell: (m: MemberRow) =>
                        m.isSelf ? (
                          <span className="text-sm">{m.roleName}</span>
                        ) : (
                          <MemberControls memberId={m.id} memberName={m.name || m.email} roleKey={m.roleKey} status={m.status} />
                        ),
                    },
                  ]
                : MEMBER_COLUMNS
            }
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
