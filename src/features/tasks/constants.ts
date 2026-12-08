import { z } from "zod";

export const TASK_STATUSES = ["open", "in_progress", "done", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  done: "Done",
  cancelled: "Cancelled",
};
export const OPEN_TASK_STATUSES: readonly TaskStatus[] = ["open", "in_progress"];

/** Overdue = has a deadline in the past and is still open / in progress. */
export function isTaskOverdue(t: { status: string; due_at: string | null }, now: Date = new Date()): boolean {
  return Boolean(t.due_at) && (OPEN_TASK_STATUSES as readonly string[]).includes(t.status) && new Date(t.due_at!) < now;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const optionalUuid = z
  .string()
  .trim()
  .refine((v) => v === "" || UUID_RE.test(v), "Choose a valid option")
  .transform((v) => (v === "" ? null : v));

export const createTaskSchema = z.object({
  title: z.string().trim().min(3, "Give the task a short title").max(200, "Too long"),
  description: z
    .string()
    .trim()
    .max(2000, "Too long")
    .transform((v) => (v === "" ? null : v)),
  shipmentId: optionalUuid,
  assignedTo: optionalUuid,
  dueAt: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), "Enter a date and time")
    .transform((v) => (v === "" ? null : new Date(`${v}:00Z`).toISOString())),
  priority: z.enum(["low", "normal", "high", "urgent"], { message: "Choose a priority" }),
});

export const taskStatusSchema = z.object({
  taskId: z.string().trim().regex(UUID_RE, "Missing task"),
  status: z.enum(TASK_STATUSES, { message: "Choose a status" }),
});
