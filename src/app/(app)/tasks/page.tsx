import type { Metadata } from "next";
import Link from "next/link";
import { ListChecks } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PRIORITY_LABELS, PRIORITY_TONES, type Priority } from "@/features/shipments/constants";
import { profileNames, staffOptions } from "@/features/shipments/queries";
import { CreateTaskForm, TaskStatusForm } from "@/features/tasks/components/task-forms";
import { OPEN_TASK_STATUSES, isTaskOverdue, type TaskStatus } from "@/features/tasks/constants";
import { requireStaff } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tasks" };

type Props = { searchParams: Promise<{ view?: string; shipment?: string }> };

const VIEWS = ["mine", "open", "overdue", "all"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABELS: Record<View, string> = { mine: "My tasks", open: "All open", overdue: "Overdue", all: "Everything" };

type Row = {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_at: string | null;
  assigned_to: string | null;
  shipment_id: string | null;
  shipments: { reference: string } | null;
};

const dtFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

export default async function TasksPage({ searchParams }: Props) {
  const ctx = await requireStaff();
  const canView = hasPermission(ctx.permissions, "tasks.view");
  const canManage = hasPermission(ctx.permissions, "tasks.manage");
  const sp = await searchParams;
  // Anyone can see tasks assigned to them; the wider views need tasks.view.
  const view: View = (VIEWS as readonly string[]).includes(sp.view ?? "") && (canView || sp.view === "mine") ? (sp.view as View) : "mine";
  if (!canView && view !== "mine") return <AccessDenied title="Tasks" />;
  const prefillShipment = sp.shipment && /^[0-9a-f-]{36}$/i.test(sp.shipment) ? sp.shipment : undefined;

  const db = await createClient();
  let query = db
    .from("tasks")
    .select("id, title, status, priority, due_at, assigned_to, shipment_id, shipments(reference)")
    .eq("company_id", ctx.company.id);
  if (view === "mine") query = query.eq("assigned_to", ctx.userId).in("status", [...OPEN_TASK_STATUSES]);
  if (view === "open") query = query.in("status", [...OPEN_TASK_STATUSES]);
  if (view === "overdue") query = query.in("status", [...OPEN_TASK_STATUSES]).lt("due_at", new Date().toISOString());
  const { data } = await query.order("due_at", { ascending: true, nullsFirst: false }).limit(300);
  const rows = (data ?? []) as Row[];

  const [names, staff, shipmentsRes] = await Promise.all([
    profileNames(db, rows.map((r) => r.assigned_to)),
    canManage ? staffOptions(db, ctx.company.id) : Promise.resolve([]),
    canManage
      ? db.from("shipments").select("id, reference, commodity").eq("company_id", ctx.company.id).in("status", ["booked", "in_progress", "on_hold"]).order("created_at", { ascending: false }).limit(300)
      : Promise.resolve({ data: [] as { id: string; reference: string; commodity: string }[] }),
  ]);
  const shipments = (shipmentsRes.data ?? []).map((s) => ({ value: s.id, label: `${s.reference} · ${s.commodity}` }));

  const columns: DataTableColumn<Row>[] = [
    { key: "title", header: "Task", cell: (t) => <span className="font-medium">{t.title}</span> },
    {
      key: "shipment",
      header: "Shipment",
      cell: (t) =>
        t.shipments ? (
          <Link href={`/shipments/${t.shipment_id}`} className="tabular text-primary hover:underline">
            {t.shipments.reference}
          </Link>
        ) : (
          "—"
        ),
    },
    { key: "assignee", header: "Assigned to", cell: (t) => (t.assigned_to ? (names.get(t.assigned_to) ?? "Former user") : "Unassigned") },
    {
      key: "due",
      header: "Deadline",
      className: "tabular whitespace-nowrap",
      cell: (t) => (
        <span className="inline-flex items-center gap-2">
          {t.due_at ? dtFmt.format(new Date(t.due_at)) : "—"}
          {isTaskOverdue(t) && <StatusBadge tone="danger" label="Overdue" />}
        </span>
      ),
    },
    { key: "priority", header: "Priority", cell: (t) => <StatusBadge tone={PRIORITY_TONES[t.priority as Priority]} label={PRIORITY_LABELS[t.priority as Priority]} dot={false} /> },
    {
      key: "status",
      header: "Status",
      cell: (t) =>
        canManage || t.assigned_to === ctx.userId ? (
          <TaskStatusForm taskId={t.id} status={t.status as TaskStatus} title={t.title} canCancel={canManage} />
        ) : (
          t.status
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Operations" title="Tasks" description="Staff assignments with deadlines and priorities. Overdue tasks are flagged." />

      <nav aria-label="Task views" className="flex flex-wrap gap-2">
        {VIEWS.filter((v) => canView || v === "mine").map((v) => (
          <Button key={v} asChild variant={v === view ? "default" : "outline"} className="h-8">
            <Link href={`/tasks?view=${v}`} aria-current={v === view ? "page" : undefined}>
              {VIEW_LABELS[v]}
            </Link>
          </Button>
        ))}
      </nav>

      <DataTable
        caption="Tasks"
        columns={columns}
        rows={rows}
        getRowKey={(t) => t.id}
        empty={<EmptyState icon={ListChecks} title={view === "overdue" ? "No overdue tasks" : "No tasks here"} description={view === "mine" ? "Tasks assigned to you will appear here." : undefined} />}
      />

      {canManage && (
        <Card className="shadow-surface" id="new-task">
          <CardHeader>
            <CardTitle className="text-sm">New task</CardTitle>
          </CardHeader>
          <CardContent>
            <CreateTaskForm staff={staff} shipments={shipments} defaultShipmentId={prefillShipment} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
