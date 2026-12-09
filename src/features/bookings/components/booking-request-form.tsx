"use client";

import { useActionState, useState } from "react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { idleState } from "@/lib/forms";
import { cn } from "@/lib/utils";

import { CONTAINER_SIZES, CONTAINER_SIZE_LABELS } from "../constants";
import { submitBookingRequestAction } from "../portal-actions";

type Account = { id: string; name: string; defaultDirection: "import" | "export" };

function Choice({
  name,
  value,
  checked,
  onChange,
  title,
  hint,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (v: string) => void;
  title: string;
  hint: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer flex-col rounded-md border px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40",
        checked ? "border-primary bg-accent" : "hover:bg-muted/50",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="sr-only" />
      <span className="font-medium">{title}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </label>
  );
}

/**
 * Client booking request. Kept short: what, how much, from where to where and
 * when. Everything else (vessel, booking number, containers) is done by the
 * agency and shows up in the client's shipment once confirmed.
 */
export function BookingRequestForm({ accounts, submissionId, today }: { accounts: Account[]; submissionId: string; today: string }) {
  const [state, action] = useActionState(submitBookingRequestAction, idleState);
  const v = state.values ?? {};
  const err = state.fieldErrors ?? {};
  const first = accounts[0];
  const [clientId, setClientId] = useState(v.clientId || first?.id || "");
  const account = accounts.find((a) => a.id === clientId);
  const [direction, setDirection] = useState(v.direction || account?.defaultDirection || "export");
  const [loadType, setLoadType] = useState(v.loadType || "fcl");
  const isExport = direction === "export";

  return (
    <form action={action} className="space-y-6" noValidate>
      <input type="hidden" name="submissionId" value={submissionId} />

      {accounts.length > 1 ? (
        <SelectField
          name="clientId"
          label="Account"
          required
          options={accounts.map((a) => ({ value: a.id, label: a.name }))}
          value={clientId}
          onChange={(e) => {
            setClientId(e.target.value);
            const next = accounts.find((a) => a.id === e.target.value);
            if (next) setDirection(next.defaultDirection);
          }}
          error={err.clientId}
          wrapperClassName="max-w-sm"
        />
      ) : (
        <input type="hidden" name="clientId" value={clientId} />
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">1. What do you need?</legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Import or export">
          <Choice name="direction" value="export" checked={isExport} onChange={setDirection} title="Export" hint="Ship goods out of Ghana" />
          <Choice name="direction" value="import" checked={!isExport} onChange={setDirection} title="Import" hint="Bring goods into Ghana" />
        </div>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Container type">
          <Choice name="loadType" value="fcl" checked={loadType === "fcl"} onChange={setLoadType} title="Full container (FCL)" hint="One or more containers for your cargo only" />
          <Choice name="loadType" value="lcl" checked={loadType === "lcl"} onChange={setLoadType} title="Shared container (LCL)" hint="Smaller cargo shipped with others" />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-medium">2. Your cargo</legend>
        <TextField name="commodity" label="Goods" required maxLength={300} defaultValue={v.commodity} error={err.commodity} placeholder="e.g. Cocoa beans in jute bags" />
        <div className="grid gap-4 sm:grid-cols-3">
          {loadType === "fcl" ? (
            <>
              <TextField name="containerCount" label="Number of containers" required inputMode="numeric" defaultValue={v.containerCount ?? "1"} error={err.containerCount} />
              <SelectField
                name="containerSize"
                label="Container size"
                options={CONTAINER_SIZES.map((s) => ({ value: s, label: CONTAINER_SIZE_LABELS[s] }))}
                defaultValue={v.containerSize || "40ft"}
                error={err.containerSize}
              />
            </>
          ) : (
            <TextField name="volumeCbm" label="Volume (m³)" inputMode="decimal" defaultValue={v.volumeCbm} error={err.volumeCbm} hint="An estimate is fine" />
          )}
          <TextField name="grossWeightKg" label="Total weight (kg)" inputMode="decimal" defaultValue={v.grossWeightKg} error={err.grossWeightKg} hint="Optional" />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-medium">3. Route and timing</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="portOfLoading"
            label="From (port of loading)"
            required
            maxLength={100}
            defaultValue={v.portOfLoading ?? (isExport ? "Tema" : "")}
            key={`pol-${direction}`}
            error={err.portOfLoading}
          />
          <TextField
            name="portOfDischarge"
            label="To (port of discharge)"
            required
            maxLength={100}
            defaultValue={v.portOfDischarge ?? (isExport ? "" : "Tema")}
            key={`pod-${direction}`}
            error={err.portOfDischarge}
          />
          <TextField name="finalDestination" label="Final destination" maxLength={150} defaultValue={v.finalDestination} error={err.finalDestination} hint="If different from the port" />
          <TextField
            name="preferredDate"
            label={isExport ? "Cargo ready from" : "Expected shipping date"}
            type="date"
            min={today}
            defaultValue={v.preferredDate}
            error={err.preferredDate}
            hint="Optional"
          />
        </div>
        <TextField
          name="cargoAddress"
          label={isExport ? "Where should we collect the cargo?" : "Where should we deliver the cargo?"}
          maxLength={300}
          defaultValue={v.cargoAddress}
          error={err.cargoAddress}
          hint="Optional"
        />
      </fieldset>

      <TextareaField name="notes" label="Anything else we should know?" rows={3} maxLength={1000} defaultValue={v.notes} error={err.notes} />

      <FormMessage state={state} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Sending…">Send booking request</SubmitButton>
        <p className="text-xs text-muted-foreground">We will confirm once the space is booked with the shipping line.</p>
      </div>
    </form>
  );
}
