"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { idleState } from "@/lib/forms";

import { createTaskAction, setTaskStatusAction } from "../actions";
import { TASK_STATUS_LABELS, type TaskStatus } from "../constants";

type Option = { value: string; label: string };

export function CreateTaskForm({ staff, shipments, defaultShipmentId }: { staff: Option[]; shipments: Option[]; defaultShipmentId?: string }) {
  const [state, action] = useActionState(createTaskAction, idleState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  const e = state.fieldErrors ?? {};
  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TextField name="title" label="Task" required maxLength={200} defaultValue={v.title} error={e.title} wrapperClassName="sm:col-span-2" />
        <SelectField name="assignedTo" label="Assign to" options={[{ value: "", label: "Unassigned" }, ...staff]} defaultValue={v.assignedTo ?? ""} error={e.assignedTo} />
        <SelectField
          name="priority"
          label="Priority"
          options={[
            { value: "low", label: "Low" },
            { value: "normal", label: "Normal" },
            { value: "high", label: "High" },
            { value: "urgent", label: "Urgent" },
          ]}
          defaultValue={v.priority ?? "normal"}
        />
        <TextField name="dueAt" label="Deadline (GMT)" type="datetime-local" defaultValue={v.dueAt} error={e.dueAt} />
        <SelectField
          name="shipmentId"
          label="Shipment"
          options={[{ value: "", label: "Not linked" }, ...shipments]}
          defaultValue={v.shipmentId ?? defaultShipmentId ?? ""}
          error={e.shipmentId}
          wrapperClassName="sm:col-span-2 lg:col-span-3"
        />
        <TextareaField name="description" label="Details" rows={2} maxLength={2000} defaultValue={v.description} error={e.description} wrapperClassName="sm:col-span-2 lg:col-span-4" />
      </div>
      <SubmitButton pendingLabel="Saving…">Create task</SubmitButton>
    </form>
  );
}

export function TaskStatusForm({ taskId, status, title, canCancel }: { taskId: string; status: TaskStatus; title: string; canCancel: boolean }) {
  const [state, action] = useActionState(setTaskStatusAction, idleState);
  const [, startTransition] = useTransition();
  const options = (["open", "in_progress", "done", "cancelled"] as const)
    .filter((s) => s !== "cancelled" || canCancel || status === "cancelled")
    .map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] }));
  // Submitted manually so React 19 does not reset the select to its
  // first-render value after saving; keyed on the stored status so it re-syncs.
  return (
    <form
      key={status}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="flex items-center gap-2"
    >
      <input type="hidden" name="taskId" value={taskId} />
      <select
        name="status"
        defaultValue={status}
        aria-label={`Status of ${title}`}
        className="h-8 rounded-md border border-input bg-card px-2 text-sm"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {state.status === "error" && (
        <span role="alert" className="text-xs text-danger">
          {state.message}
        </span>
      )}
    </form>
  );
}
