"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState } from "@/lib/forms";

import { saveContactAction, saveCreditTermsAction } from "../actions";

export interface ContactDefaults {
  id?: string;
  fullName?: string;
  jobTitle?: string;
  email?: string;
  phone?: string;
  isPrimary?: boolean;
}

export function ContactForm({ clientId, contact, onDone }: { clientId: string; contact?: ContactDefaults; onDone?: () => void }) {
  const [state, action] = useActionState(saveContactAction, idleState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") {
      if (!contact?.id) formRef.current?.reset();
      onDone?.();
    }
  }, [state, contact?.id, onDone]);
  const v = { fullName: contact?.fullName, jobTitle: contact?.jobTitle, email: contact?.email, phone: contact?.phone, ...(state.status === "error" ? state.values : {}) };
  const e = state.fieldErrors ?? {};
  const idp = contact?.id ? `c-${contact.id.slice(0, 8)}` : "c-new";
  return (
    <form ref={formRef} action={action} className="space-y-3" noValidate>
      <input type="hidden" name="clientId" value={clientId} />
      {contact?.id && <input type="hidden" name="contactId" value={contact.id} />}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TextField name="fullName" id={`${idp}-name`} label="Contact name" required maxLength={150} defaultValue={v.fullName} error={e.fullName} />
        <TextField name="jobTitle" id={`${idp}-title`} label="Job title" maxLength={100} defaultValue={v.jobTitle} error={e.jobTitle} />
        <TextField name="email" id={`${idp}-email`} label="Contact email" type="email" maxLength={254} defaultValue={v.email} error={e.email} />
        <TextField name="phone" id={`${idp}-phone`} label="Contact phone" type="tel" maxLength={40} defaultValue={v.phone} error={e.phone} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isPrimary" defaultChecked={contact?.isPrimary} className="size-4" /> Primary contact
        </label>
        <SubmitButton variant="outline" pendingLabel="Saving…">
          {contact?.id ? "Save contact" : "Add contact"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function EditContactToggle({ clientId, contact }: { clientId: string; contact: ContactDefaults }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="mt-2 w-full">
      <ContactForm clientId={clientId} contact={contact} onDone={() => setOpen(false)} />
    </div>
  ) : (
    <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setOpen(true)} aria-label={`Edit ${contact.fullName}`}>
      Edit
    </Button>
  );
}

export function CreditTermsForm({ clientId, defaults }: { clientId: string; defaults: { paymentTermsDays?: string; creditLimit?: string; currency?: string; notes?: string } }) {
  const [state, action] = useActionState(saveCreditTermsAction, idleState);
  const v = { ...defaults, ...(state.status === "error" ? state.values : {}) };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="clientId" value={clientId} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField name="paymentTermsDays" label="Payment terms (days)" inputMode="numeric" required defaultValue={v.paymentTermsDays ?? "30"} error={e.paymentTermsDays} />
        <TextField name="creditLimit" label="Credit limit" inputMode="decimal" defaultValue={v.creditLimit} error={e.creditLimit} />
        <SelectField
          name="currency"
          label="Currency"
          options={[
            { value: "GHS", label: "GHS — Ghana cedi" },
            { value: "USD", label: "USD — US dollar" },
          ]}
          defaultValue={v.currency ?? "GHS"}
          error={e.currency}
        />
        <TextareaField name="notes" label="Credit notes" rows={2} maxLength={500} defaultValue={v.notes} error={e.notes} wrapperClassName="sm:col-span-3" />
      </div>
      <SubmitButton variant="outline" pendingLabel="Saving…">
        Save credit terms
      </SubmitButton>
    </form>
  );
}
