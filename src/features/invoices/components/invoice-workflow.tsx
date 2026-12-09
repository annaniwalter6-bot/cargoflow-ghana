"use client";

import { useActionState, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, Loader2, Send, Stamp, Undo2 } from "lucide-react";

import { FormMessage, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";

import { approveInvoiceAction, issueInvoiceAction, rejectInvoiceAction, submitInvoiceAction } from "../workflow-actions";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * Workflow controls for one invoice. They call the existing database RPCs via
 * server actions; on success the action redirects back with an event banner.
 * Forms submit via onSubmit + startTransition so typed text survives an error.
 */
function useWorkflowForm(action: Action) {
  const [state, run, pending] = useActionState(action, idleState);
  const [, startTransition] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => run(fd));
  };
  return { state, pending, onSubmit };
}

function Busy({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </>
  );
}

export function SubmitForApprovalForm({ invoiceId, blockedReason }: { invoiceId: string; blockedReason?: string | null }) {
  const { state, pending, onSubmit } = useWorkflowForm(submitInvoiceAction);
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <p className="text-xs text-muted-foreground">
        Submitting locks the draft. An approver (Managing Director or Administrator) who did not draft it reviews it next.
      </p>
      {blockedReason && <p className="text-xs font-medium text-warning">{blockedReason}</p>}
      <Button type="submit" className="h-9" disabled={pending || Boolean(blockedReason)}>
        <Busy pending={pending}>
          {!pending && <Send className="size-4" aria-hidden="true" />}
          Submit for approval
        </Busy>
      </Button>
      <FormMessage state={state} />
    </form>
  );
}

export function ApproveForm({ invoiceId }: { invoiceId: string }) {
  const { state, pending, onSubmit } = useWorkflowForm(approveInvoiceAction);
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <Button type="submit" className="h-9 w-full sm:w-auto" disabled={pending}>
        <Busy pending={pending}>
          {!pending && <CheckCircle2 className="size-4" aria-hidden="true" />}
          Approve invoice
        </Busy>
      </Button>
      <FormMessage state={state} />
    </form>
  );
}

export function RejectForm({ invoiceId }: { invoiceId: string }) {
  const { state, pending, onSubmit } = useWorkflowForm(rejectInvoiceAction);
  const [open, setOpen] = useState(state.status === "error");
  if (!open) {
    return (
      <Button type="button" variant="outline" className="h-9 w-full sm:w-auto" onClick={() => setOpen(true)}>
        <Undo2 className="size-4" aria-hidden="true" />
        Reject…
      </Button>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-lg border border-danger/20 bg-danger-soft/40 p-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <TextareaField
        name="reason"
        id="reject-reason"
        label="Reason for rejection"
        required
        rows={3}
        maxLength={500}
        defaultValue={state.values?.reason}
        error={state.fieldErrors?.reason}
        hint="Shown to the drafter on the returned draft and kept in the history."
      />
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className="h-9" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" className="h-9" disabled={pending}>
          <Busy pending={pending}>Send back to draft</Busy>
        </Button>
      </div>
    </form>
  );
}

export function IssueForm({ invoiceId, currency, today }: { invoiceId: string; currency: string; today: string }) {
  const { state, pending, onSubmit } = useWorkflowForm(issueInvoiceAction);
  const [confirming, setConfirming] = useState(false);
  const err = state.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          name="issueDate"
          id="issue-date"
          label="Issue date"
          type="date"
          defaultValue={state.values?.issueDate ?? today}
          error={err.issueDate}
          hint="Tax is checked against the rates in force on this date."
        />
        {currency !== "GHS" && (
          <TextField
            name="exchangeRate"
            id="exchange-rate"
            label={`Exchange rate (GHS per ${currency})`}
            inputMode="decimal"
            placeholder="Latest recorded rate"
            defaultValue={state.values?.exchangeRate}
            error={err.exchangeRate}
            hint="Leave blank to use the latest rate recorded on or before the issue date."
          />
        )}
      </div>
      <FormMessage state={state} />
      {confirming ? (
        <div className="space-y-2 rounded-lg border border-warning/30 bg-warning-soft/50 p-3" role="group" aria-label="Confirm issue">
          <p className="text-sm">
            Issuing assigns the invoice number, posts it to the ledger and makes it final. It can no longer be edited, only voided later.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" className="h-9" onClick={() => setConfirming(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" className="h-9" disabled={pending}>
              <Busy pending={pending}>
                {!pending && <Stamp className="size-4" aria-hidden="true" />}
                Confirm and issue
              </Busy>
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" className="h-9 w-full sm:w-auto" onClick={() => setConfirming(true)}>
          <Stamp className="size-4" aria-hidden="true" />
          Issue invoice…
        </Button>
      )}
    </form>
  );
}
