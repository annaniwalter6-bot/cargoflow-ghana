"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState } from "@/lib/forms";

import { importSchedulesAction, saveScheduleAction, type ImportResult } from "../actions";

type Option = { value: string; label: string };

export interface ScheduleDefaults {
  vesselName?: string;
  imoNumber?: string;
  shippingLineId?: string;
  voyageNumber?: string;
  port?: string;
  terminal?: string;
  eta?: string;
  etd?: string;
  ata?: string;
  atd?: string;
  manifestReference?: string;
  notes?: string;
}

export function ScheduleForm({ scheduleId, defaults, shippingLines }: { scheduleId?: string; defaults: ScheduleDefaults; shippingLines: Option[] }) {
  const [state, action] = useActionState(saveScheduleAction, idleState);
  const v = { ...defaults, ...(state.values ?? {}) } as ScheduleDefaults;
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      {scheduleId && <input type="hidden" name="scheduleId" value={scheduleId} />}
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <TextField name="vesselName" label="Vessel name" required maxLength={100} defaultValue={v.vesselName} error={e.vesselName} />
        <TextField name="imoNumber" label="IMO number" maxLength={11} defaultValue={v.imoNumber} error={e.imoNumber} hint="7 digits, if known." />
        <SelectField name="shippingLineId" label="Shipping line" options={[{ value: "", label: "— None —" }, ...shippingLines]} defaultValue={v.shippingLineId ?? ""} error={e.shippingLineId} />
        <TextField name="voyageNumber" label="Voyage" required maxLength={40} defaultValue={v.voyageNumber} error={e.voyageNumber} />
        <TextField name="port" label="Port" required maxLength={100} defaultValue={v.port ?? "Tema"} error={e.port} />
        <TextField name="terminal" label="Terminal" maxLength={100} defaultValue={v.terminal} error={e.terminal} />
        <TextField name="eta" label="ETA (GMT)" type="datetime-local" defaultValue={v.eta} error={e.eta} />
        <TextField name="etd" label="ETD (GMT)" type="datetime-local" defaultValue={v.etd} error={e.etd} />
        <TextField name="manifestReference" label="Manifest reference" maxLength={60} defaultValue={v.manifestReference} error={e.manifestReference} />
        <TextField name="ata" label="Actual arrival (GMT)" type="datetime-local" defaultValue={v.ata} error={e.ata} />
        <TextField name="atd" label="Actual departure (GMT)" type="datetime-local" defaultValue={v.atd} error={e.atd} />
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="verified" defaultChecked className="size-4" />
          Mark as verified now
        </label>
        <TextareaField name="notes" label="Notes" rows={2} maxLength={500} defaultValue={v.notes} error={e.notes} wrapperClassName="sm:col-span-2 lg:col-span-3" />
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Saving…">{scheduleId ? "Save changes" : "Add schedule"}</SubmitButton>
        <Button asChild variant="ghost" className="h-9">
          <Link href={scheduleId ? `/vessels/${scheduleId}` : "/vessels"}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

const initialImport: ImportResult = idleState;

export function ImportSchedulesForm() {
  const [state, action] = useActionState(importSchedulesAction, initialImport);
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      {state.rowErrors && state.rowErrors.length > 0 && (
        <ul className="max-h-60 space-y-1 overflow-auto rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger" aria-label="Rows with errors">
          {state.rowErrors.map((r) => (
            <li key={r.line}>
              Line {r.line}: {r.message}
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1.5">
        <label htmlFor="file" className="text-[0.8125rem] font-medium">
          CSV file
        </label>
        <input id="file" name="file" type="file" accept=".csv,text/csv" required className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-2 file:py-1 file:text-sm" />
        <p className="text-xs text-muted-foreground">Maximum 2 MB / 2,000 rows. Required columns: vessel_name, voyage_number, port.</p>
      </div>
      <SubmitButton pendingLabel="Importing…">Import schedules</SubmitButton>
    </form>
  );
}
