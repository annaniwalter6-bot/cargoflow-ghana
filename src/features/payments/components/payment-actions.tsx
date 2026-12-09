"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { Loader2, Undo2 } from "lucide-react";

import { FormMessage, TextareaField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";
import { addMoney, formatMoney, isCurrency, subtractMoney, toMinor } from "@/lib/money";

import { allocatePaymentAction, reversePaymentAction } from "../actions";
import type { PayableInvoiceOption } from "./payment-form";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

function useActionForm(action: Action, extra?: (fd: FormData) => void) {
  const [state, run, pending] = useActionState(action, idleState);
  const [, startTransition] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    extra?.(fd);
    startTransition(() => run(fd));
  };
  return { state, pending, onSubmit };
}

const MONEY_RE = /^\d+(\.\d{1,2})?$/;
const asMoney = (v: string) => {
  const s = v.trim().replace(/,/g, "");
  if (!MONEY_RE.test(s)) return null;
  const [w, f = ""] = s.split(".");
  return `${w}.${f.padEnd(2, "0")}`;
};

/** Applies a payment's remaining client credit to unpaid invoices (adjustment). */
export function AllocateCreditForm({
  paymentId,
  currency,
  unallocated,
  invoices,
}: {
  paymentId: string;
  currency: string;
  unallocated: string;
  invoices: PayableInvoiceOption[];
}) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const entries = invoices
    .map((inv) => ({ inv, amount: asMoney(amounts[inv.id] ?? "") }))
    .filter((e) => e.amount && toMinor(e.amount) > 0n);
  const applied = addMoney("0.00", ...entries.map((e) => e.amount!));
  const left = subtractMoney(unallocated, applied);
  const over = toMinor(left) < 0n;
  const { state, pending, onSubmit } = useActionForm(allocatePaymentAction, (fd) =>
    fd.set("allocations", JSON.stringify(entries.map((e) => ({ invoiceId: e.inv.id, amount: e.amount })))),
  );
  const cur = (v: string) => (isCurrency(currency) ? formatMoney(v, currency) : `${currency} ${v}`);

  if (invoices.length === 0) {
    return <p className="text-sm text-muted-foreground">No unpaid {currency} invoices for this client to apply the credit to.</p>;
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3" data-testid="allocate-credit">
      <input type="hidden" name="paymentId" value={paymentId} />
      <ul className="divide-y rounded-lg border">
        {invoices.map((inv) => (
          <li key={inv.id} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm">
              <span className="tabular font-medium">{inv.invoiceNumber}</span>
              <span className="text-muted-foreground"> · balance {cur(inv.balanceDue)}</span>
            </span>
            <input
              inputMode="decimal"
              placeholder="0.00"
              className="h-8 w-full rounded-md border border-input bg-card px-2 text-right text-sm tabular outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 sm:w-36"
              value={amounts[inv.id] ?? ""}
              onChange={(e) => setAmounts((a) => ({ ...a, [inv.id]: e.target.value }))}
              aria-label={`Credit to apply to ${inv.invoiceNumber}`}
            />
          </li>
        ))}
      </ul>
      <p className={over ? "text-xs font-medium text-danger" : "text-xs text-muted-foreground"}>
        {over ? `That is ${cur(subtractMoney("0.00", left))} more than the available credit.` : `Credit left after this: ${cur(left)}`}
      </p>
      <FormMessage state={state} />
      <Button type="submit" className="h-9" disabled={pending || over || entries.length === 0}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        Apply credit
      </Button>
    </form>
  );
}

/** Reverses a recorded payment through the existing reversal workflow (records are kept). */
export function ReversePaymentForm({ paymentId }: { paymentId: string }) {
  const { state, pending, onSubmit } = useActionForm(reversePaymentAction);
  const [open, setOpen] = useState(false);
  if (!open && state.status !== "error") {
    return (
      <Button type="button" variant="outline" className="h-9" onClick={() => setOpen(true)}>
        <Undo2 className="size-4" aria-hidden="true" />
        Reverse payment…
      </Button>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-lg border border-danger/20 bg-danger-soft/40 p-3">
      <input type="hidden" name="paymentId" value={paymentId} />
      <p className="text-sm">
        Reversing undoes this payment and all its allocations: invoice balances are restored and a reversing journal is posted. The receipt stays on
        record, marked reversed.
      </p>
      <TextareaField
        name="reason"
        id="reverse-reason"
        label="Reason for reversal"
        required
        rows={2}
        maxLength={500}
        defaultValue={state.values?.reason}
        error={state.fieldErrors?.reason}
      />
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className="h-9" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" className="h-9" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Reverse payment
        </Button>
      </div>
    </form>
  );
}
