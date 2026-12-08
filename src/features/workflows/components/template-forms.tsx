"use client";

import { useActionState, useEffect, useRef } from "react";

import { FormMessage, SubmitButton, TextField } from "@/components/forms/form-controls";
import { idleState } from "@/lib/forms";

import { saveTemplateAction } from "../actions";

export interface TemplateRow {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isRequired: boolean;
  isActive: boolean;
}

export function TemplateForm({ direction, template, nextOrder }: { direction: "import" | "export"; template?: TemplateRow; nextOrder?: number }) {
  const [state, action] = useActionState(saveTemplateAction, idleState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success" && !template) formRef.current?.reset();
  }, [state, template]);
  const idp = template ? `t-${template.id.slice(0, 8)}` : `t-new-${direction}`;
  return (
    <form ref={formRef} action={action} className="space-y-2" noValidate>
      {template ? <input type="hidden" name="templateId" value={template.id} /> : <input type="hidden" name="direction" value={direction} />}
      <div className="grid gap-2 sm:grid-cols-[5rem_minmax(0,1fr)_auto_auto_auto] sm:items-end">
        <TextField name="sortOrder" id={`${idp}-order`} label="Order" inputMode="numeric" defaultValue={String(template?.sortOrder ?? nextOrder ?? 100)} error={state.fieldErrors?.sortOrder} />
        <TextField
          name="name"
          id={`${idp}-name`}
          label={template ? "Milestone" : `New ${direction} milestone`}
          maxLength={120}
          defaultValue={template?.name}
          error={state.fieldErrors?.name}
        />
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="isRequired" defaultChecked={template?.isRequired} className="size-4" aria-label={`Required: ${template?.name ?? "new milestone"}`} /> Required
        </label>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" value="on" defaultChecked={template ? template.isActive : true} className="size-4" aria-label={`Active: ${template?.name ?? "new milestone"}`} /> Active
        </label>
        <SubmitButton variant="outline" pendingLabel="…">
          {template ? "Save" : "Add"}
        </SubmitButton>
      </div>
      <input type="hidden" name="description" value={template?.description ?? ""} />
      {state.status !== "idle" && <FormMessage state={state} />}
    </form>
  );
}
