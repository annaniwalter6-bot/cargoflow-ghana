"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { createTaskSchema, taskStatusSchema } from "./constants";

export async function createTaskAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "tasks.manage")) {
    return errorState("You do not have permission to create tasks.");
  }
  const values = formValues(formData, ["title", "description", "shipmentId", "assignedTo", "dueAt", "priority"]);
  const parsed = createTaskSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;

  const db = await createClient();
  const { error } = await db.from("tasks").insert({
    company_id: ctx.company.id,
    title: v.title,
    description: v.description,
    shipment_id: v.shipmentId,
    assigned_to: v.assignedTo,
    due_at: v.dueAt,
    priority: v.priority,
  });
  if (error) {
    const msg = error.code === "23514" && error.message && !/check constraint/.test(error.message) ? error.message : "The task could not be saved.";
    return errorState(msg, undefined, values);
  }
  revalidatePath("/tasks");
  if (v.shipmentId) revalidatePath(`/shipments/${v.shipmentId}`);
  return successState("Task created.");
}

/** Managers change any task; assignees can progress/complete their own (database-enforced). */
export async function setTaskStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff") return errorState("You do not have permission to update tasks.");
  const parsed = taskStatusSchema.safeParse({ taskId: formString(formData, "taskId"), status: formString(formData, "status") });
  if (!parsed.success) return errorState("Choose a valid status.");
  if (parsed.data.status === "cancelled" && !hasPermission(ctx.permissions, "tasks.manage")) {
    return errorState("Only managers can cancel tasks.");
  }
  const db = await createClient();
  const { data, error } = await db.from("tasks").update({ status: parsed.data.status }).eq("id", parsed.data.taskId).select("id, shipment_id");
  if (error) return errorState(error.code === "42501" ? "You can only update tasks assigned to you." : "The task could not be updated.");
  if (!data?.length) return errorState("You can only update tasks assigned to you.");
  revalidatePath("/tasks");
  if (data[0]?.shipment_id) revalidatePath(`/shipments/${data[0].shipment_id}`);
  return successState("Task updated.");
}
