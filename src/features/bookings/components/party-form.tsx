"use client";

import { useActionState } from "react";

import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/forms/form-controls";
import { idleState } from "@/lib/forms";

import { addPartyAction } from "../actions";
import { PARTY_ROLES, PARTY_ROLE_LABELS } from "../constants";

/** Add a stakeholder (shipper, consignee, haulier, depot …) to a case. */
export function PartyForm({ shipmentId }: { shipmentId: string }) {
  const [state, action] = useActionState(addPartyAction, idleState);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  const err = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-3" aria-label="Add stakeholder">
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          name="role"
          label="Role"
          options={PARTY_ROLES.map((r) => ({ value: r, label: PARTY_ROLE_LABELS[r] }))}
          defaultValue={v.role || "shipper"}
          error={err.role}
        />
        <TextField name="name" label="Name / company" required maxLength={150} defaultValue={v.name} error={err.name} />
        <TextField name="contactPerson" label="Contact person" maxLength={100} defaultValue={v.contactPerson} error={err.contactPerson} />
        <TextField name="phone" label="Phone" type="tel" maxLength={40} defaultValue={v.phone} error={err.phone} />
        <TextField name="email" label="Email" type="email" maxLength={254} defaultValue={v.email} error={err.email} />
        <TextField name="notes" label="Note" maxLength={300} defaultValue={v.notes} error={err.notes} wrapperClassName="sm:col-span-1 lg:col-span-2" />
        <div className="flex items-end">
          <SubmitButton variant="outline" pendingLabel="Adding…">
            Add stakeholder
          </SubmitButton>
        </div>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
