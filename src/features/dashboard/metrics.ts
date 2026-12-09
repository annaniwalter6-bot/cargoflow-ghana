import "server-only";

import type { StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const ACTIVE = ["booked", "in_progress", "on_hold"];

/** Ghana is GMT all year: "today" is the UTC calendar date. */
export function todayGh(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export interface OperationalMetrics {
  activeImports?: number;
  activeExports?: number;
  completedLast30?: number;
  containersInTransit?: number;
  containerAlerts?: number;
  upcomingArrivals?: number;
  delayedShipments?: number;
  overdueTasks?: number;
  overdueTasksAreMine: boolean;
}

/**
 * Live operational counts. Every query runs as the user (RLS-scoped); a metric
 * the role may not see is left undefined (never shown as zero or invented).
 */
export async function getOperationalMetrics(ctx: StaffContext): Promise<OperationalMetrics> {
  const db = await createClient();
  const cid = ctx.company.id;
  const now = new Date();
  const canShip = hasPermission(ctx.permissions, "shipments.view");
  const canVessels = hasPermission(ctx.permissions, "vessels.view");
  const canTasks = hasPermission(ctx.permissions, "tasks.view");

  const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count: c, error } = await q;
    return error || c === null ? undefined : c;
  };

  const shipments = () => db.from("shipments").select("id", { count: "exact", head: true }).eq("company_id", cid);
  const tracking = () => db.from("shipment_container_tracking").select("shipment_container_id", { count: "exact", head: true }).eq("company_id", cid);

  const [activeImports, activeExports, completedLast30, containersInTransit, containerAlerts, delayedShipments, upcomingArrivals, overdueTasks] = await Promise.all([
    canShip ? count(shipments().eq("direction", "import").in("status", ACTIVE)) : undefined,
    canShip ? count(shipments().eq("direction", "export").in("status", ACTIVE)) : undefined,
    canShip ? count(shipments().eq("status", "completed").gte("completed_at", new Date(now.getTime() - 30 * 86_400_000).toISOString())) : undefined,
    canShip ? count(tracking().eq("last_event", "loaded").in("shipment_status", ACTIVE)) : undefined,
    canShip
      ? count(tracking().in("shipment_status", ACTIVE).or("demurrage_state.in.(overdue,due_soon),detention_state.in.(overdue,due_soon)"))
      : undefined,
    canShip ? count(shipments().in("status", ACTIVE).lt("eta", todayGh(now)).is("ata", null)) : undefined,
    canVessels
      ? count(
          db
            .from("vessel_schedules")
            .select("id", { count: "exact", head: true })
            .eq("company_id", cid)
            .is("ata", null)
            .gte("eta", now.toISOString())
            .lte("eta", new Date(now.getTime() + 7 * 86_400_000).toISOString()),
        )
      : undefined,
    count(
      (() => {
        const q = db
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .eq("company_id", cid)
          .in("status", ["open", "in_progress"])
          .lt("due_at", now.toISOString());
        return canTasks ? q : q.eq("assigned_to", ctx.userId);
      })(),
    ),
  ]);

  return {
    activeImports,
    activeExports,
    completedLast30,
    containersInTransit,
    containerAlerts,
    upcomingArrivals,
    delayedShipments,
    overdueTasks,
    overdueTasksAreMine: !canTasks,
  };
}

export interface TopbarAlert {
  id: string;
  label: string;
  href: string;
  tone: "danger" | "warning";
  /** Number behind the alert (used for sidebar badges). */
  count?: number;
}

/** Alerts for the notifications popover (only real, non-zero conditions). */
export async function getTopbarAlerts(ctx: StaffContext): Promise<TopbarAlert[]> {
  const db = await createClient();
  const now = new Date();
  const alerts: TopbarAlert[] = [];
  const { count: myOverdue } = await db
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("company_id", ctx.company.id)
    .eq("assigned_to", ctx.userId)
    .in("status", ["open", "in_progress"])
    .lt("due_at", now.toISOString());
  if (myOverdue) alerts.push({ id: "my-overdue-tasks", label: `${myOverdue} overdue task${myOverdue === 1 ? "" : "s"} assigned to you`, href: "/tasks?view=mine", tone: "danger" });

  if (hasPermission(ctx.permissions, "shipments.view")) {
    const { count: newRequests } = await db
      .from("booking_requests")
      .select("id", { count: "exact", head: true })
      .eq("company_id", ctx.company.id)
      .eq("status", "submitted");
    if (newRequests) {
      alerts.push({
        id: "booking-requests",
        label: `${newRequests} new booking request${newRequests === 1 ? "" : "s"} from clients`,
        href: "/bookings",
        tone: "warning",
        count: newRequests,
      });
    }
    const base = () =>
      db.from("shipment_container_tracking").select("shipment_container_id", { count: "exact", head: true }).eq("company_id", ctx.company.id).in("shipment_status", ACTIVE);
    const [{ count: overdue }, { count: soon }] = await Promise.all([
      base().or("demurrage_state.eq.overdue,detention_state.eq.overdue"),
      base().or("demurrage_state.eq.due_soon,detention_state.eq.due_soon"),
    ]);
    if (overdue) alerts.push({ id: "containers-overdue", label: `${overdue} container${overdue === 1 ? "" : "s"} past free time`, href: "/containers?view=alerts", tone: "danger" });
    if (soon) alerts.push({ id: "containers-soon", label: `${soon} container free-time deadline${soon === 1 ? "" : "s"} within 3 days`, href: "/containers?view=alerts", tone: "warning" });
    const { count: delayed } = await db
      .from("shipments")
      .select("id", { count: "exact", head: true })
      .eq("company_id", ctx.company.id)
      .in("status", ACTIVE)
      .lt("eta", todayGh(now))
      .is("ata", null);
    if (delayed) alerts.push({ id: "delayed", label: `${delayed} shipment${delayed === 1 ? "" : "s"} past ETA without arrival`, href: "/shipments?status=active&sort=eta&dir=asc", tone: "warning" });
  }
  return alerts;
}
