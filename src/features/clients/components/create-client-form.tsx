"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState } from "@/lib/forms";

import { createClientAction, updateClientAction } from "../actions";
import { CLIENT_KIND_LABELS, CLIENT_KINDS, CLIENT_TYPE_LABELS, CLIENT_TYPES } from "../schemas";

const TYPE_OPTIONS = CLIENT_TYPES.map((t) => ({ value: t, label: CLIENT_TYPE_LABELS[t] }));
const KIND_OPTIONS = CLIENT_KINDS.map((k) => ({ value: k, label: CLIENT_KIND_LABELS[k] }));

export function CreateClientForm() {
  return <ClientForm />;
}

/** Create (no clientId) or edit (with clientId + defaults) a client record. */
export function ClientForm({ clientId, defaults = {} }: { clientId?: string; defaults?: Record<string, string> }) {
  const [state, action] = useActionState(clientId ? updateClientAction : createClientAction, idleState);
  const v: Record<string, string | undefined> = { ...defaults, ...(state.values ?? {}) };
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-5" noValidate>
      {clientId && <input type="hidden" name="clientId" value={clientId} />}
      <FormMessage state={state} />

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Client name" required maxLength={200} defaultValue={v.name} error={e.name} wrapperClassName="sm:col-span-2" />
        <TextField
          name="clientCode"
          label="Client code"
          maxLength={30}
          defaultValue={v.clientCode}
          error={e.clientCode}
          hint="Optional short reference, unique within your company (e.g. ACME-01)."
          className="uppercase"
        />
        <SelectField name="clientKind" label="Company or individual" required options={KIND_OPTIONS} defaultValue={v.clientKind ?? "company"} error={e.clientKind} />
        <SelectField name="clientType" label="Client type" required options={TYPE_OPTIONS} defaultValue={v.clientType ?? "both"} error={e.clientType} />
        <TextField name="email" label="Email" type="email" maxLength={254} autoComplete="off" defaultValue={v.email} error={e.email} />
        <TextField name="phone" label="Phone" type="tel" maxLength={40} autoComplete="off" defaultValue={v.phone} error={e.phone} />
        <TextField name="tin" label="TIN" maxLength={40} defaultValue={v.tin} error={e.tin} hint="GRA Taxpayer Identification Number, if known." />
        <TextareaField name="address" label="Address" maxLength={500} rows={2} defaultValue={v.address} error={e.address} wrapperClassName="sm:col-span-2" />
        <TextareaField name="notes" label="Notes" maxLength={2000} rows={3} defaultValue={v.notes} error={e.notes} wrapperClassName="sm:col-span-2" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pendingLabel="Saving…">{clientId ? "Save changes" : "Create client"}</SubmitButton>
        <Button asChild variant="ghost" className="h-9">
          <Link href={clientId ? `/clients/${clientId}` : "/clients"}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
