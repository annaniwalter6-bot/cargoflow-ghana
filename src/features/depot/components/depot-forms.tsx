"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Loader2, Plus, X } from "lucide-react";

import { ActionForm } from "@/components/forms/action-form";
import { FormMessage, SelectField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";
import { CONTAINER_EVENT_LABELS, CONTAINER_SIZE_LABELS, CONTAINER_SIZE_TYPES, type Direction } from "@/features/shipments/constants";

import { recordDepotContainersAction, recordWeighingAction } from "../actions";
import { DEFAULT_DEPOT_EVENT, DEPOT_EVENTS, MAX_DEPOT_ROWS, type DepotRowInput } from "../constants";

const sizeOptions = [
  { value: "", label: "Choose…" },
  ...CONTAINER_SIZE_TYPES.map((s) => ({ value: s, label: CONTAINER_SIZE_LABELS[s] })),
];
const eventOptions = [{ value: "", label: "No movement yet" }, ...DEPOT_EVENTS.map((e) => ({ value: e, label: CONTAINER_EVENT_LABELS[e] }))];

type Row = DepotRowInput & { key: number };

function parseRows(json: string | undefined): DepotRowInput[] | null {
  if (!json) return null;
  try {
    const rows = JSON.parse(json) as DepotRowInput[];
    return Array.isArray(rows) && rows.length > 0 ? rows : null;
  } catch {
    return null;
  }
}

/**
 * Phone-first container entry for one case. "+ Add another container" adds a
 * line (same size as the line above); movement and location apply to every
 * line. After saving, the form clears for the next containers.
 */
export function DepotEntryForm({ shipmentId, direction, defaultSize }: { shipmentId: string; direction: Direction; defaultSize?: string }) {
  const nextKey = useRef(1);
  const blank = (sizeType = defaultSize ?? ""): Row => ({ key: nextKey.current++, containerNumber: "", sizeType, sealNumber: "" });
  const [rows, setRows] = useState<Row[]>(() => [{ key: 0, containerNumber: "", sizeType: defaultSize ?? "", sealNumber: "" }]);
  const [state, setState] = useState<ActionState>(idleState);
  const [pending, startTransition] = useTransition();
  const [round, setRound] = useState(0);
  const focusKey = useRef<number | null>(null);
  const numberInputs = useRef(new Map<number, HTMLInputElement>());

  useEffect(() => {
    if (focusKey.current === null) return;
    numberInputs.current.get(focusKey.current)?.focus();
    focusKey.current = null;
  }, [rows]);

  const err = state.fieldErrors ?? {};
  const shared = state.status === "error" ? (state.values ?? {}) : {};
  const update = (key: number, patch: Partial<DepotRowInput>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => {
    if (rows.length >= MAX_DEPOT_ROWS) return;
    const row = blank(rows.at(-1)?.sizeType || defaultSize || "");
    focusKey.current = row.key;
    setRows([...rows, row]);
  };
  const remove = (key: number) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : rs));
  const filled = rows.filter((r) => r.containerNumber.trim() !== "").length;
  const count = Math.max(filled, 1);

  return (
    <form
      aria-label="Record a container"
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await recordDepotContainersAction(fd);
          setState(result);
          if (result.status === "success") {
            const lastSize = rows.at(-1)?.sizeType || defaultSize || "";
            setRows([blank(lastSize)]);
            setRound((n) => n + 1);
          } else {
            const back = parseRows(result.values?.rows);
            if (back) setRows(back.map((r) => ({ ...r, key: nextKey.current++ })));
          }
        });
      }}
    >
      <FormMessage state={state} />
      <input type="hidden" name="shipmentId" value={shipmentId} />

      <ol className="space-y-3" aria-label="Containers to record">
        {rows.map((row, i) => (
          <li key={row.key}>
            <fieldset className="space-y-3 rounded-md border bg-muted/20 p-3" aria-label={`Container ${i + 1}`}>
              {rows.length > 1 && (
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">Container {i + 1}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    className="-mr-1 size-8 p-0 text-muted-foreground"
                    onClick={() => remove(row.key)}
                    aria-label={`Remove container ${i + 1}`}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
              <TextField
                ref={(el) => {
                  if (el) numberInputs.current.set(row.key, el);
                  else numberInputs.current.delete(row.key);
                }}
                id={`depot-number-${row.key}`}
                name="containerNumber"
                label="Container number"
                required
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="e.g. MSCU1234566"
                maxLength={15}
                className="h-11 font-mono text-base uppercase tracking-wider"
                value={row.containerNumber}
                onChange={(e) => update(row.key, { containerNumber: e.target.value })}
                error={err[`containerNumber.${i}`]}
                hint={i === 0 ? "4 letters and 7 digits, as painted on the door. The check digit is verified." : undefined}
              />
              <div className="grid grid-cols-2 gap-3">
                <SelectField
                  id={`depot-size-${row.key}`}
                  name="sizeType"
                  label="Size and type"
                  required
                  options={sizeOptions}
                  value={row.sizeType}
                  onChange={(e) => update(row.key, { sizeType: e.target.value })}
                  className="h-11"
                  error={err[`sizeType.${i}`]}
                />
                <TextField
                  id={`depot-seal-${row.key}`}
                  name="sealNumber"
                  label="Seal number"
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={40}
                  className="h-11 uppercase"
                  value={row.sealNumber}
                  onChange={(e) => update(row.key, { sealNumber: e.target.value })}
                  error={err[`sealNumber.${i}`]}
                />
              </div>
            </fieldset>
          </li>
        ))}
      </ol>

      {rows.length < MAX_DEPOT_ROWS && (
        <Button type="button" variant="outline" className="h-11 w-full border-dashed" onClick={add}>
          <Plus className="size-4" aria-hidden="true" />
          Add another container
        </Button>
      )}

      <div key={round} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            id="depot-event"
            name="eventType"
            label="Movement"
            options={eventOptions}
            defaultValue={shared.eventType ?? DEFAULT_DEPOT_EVENT[direction]}
            className="h-11"
            error={err.eventType}
          />
          <TextField
            id="depot-location"
            name="location"
            label="Depot / location"
            maxLength={150}
            placeholder="e.g. Tema Golden Jubilee depot"
            className="h-11"
            defaultValue={shared.location}
            error={err.location}
          />
        </div>
        <TextField id="depot-notes" name="notes" label="Note" maxLength={500} defaultValue={shared.notes} error={err.notes} />
        {rows.length > 1 && <p className="text-xs text-muted-foreground">Movement, location and note apply to every container above.</p>}
      </div>

      <Button type="submit" className="h-11 w-full sm:w-auto" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {pending ? "Recording…" : count === 1 ? "Record container" : `Record ${count} containers`}
      </Button>
    </form>
  );
}

export interface WeighingValues {
  vgmId: string;
  grossMassKg: string;
  method: string;
  weighbridgeTicket: string;
  weighedOn: string;
}

/** Weighbridge result for one container (saved as a draft VGM). */
export function WeighingForm({
  shipmentId,
  shipmentContainerId,
  containerNumber,
  initial,
}: {
  shipmentId: string;
  shipmentContainerId: string;
  containerNumber: string;
  initial?: WeighingValues;
}) {
  const p = `w-${shipmentContainerId}-`;
  return (
    <ActionForm action={recordWeighingAction} submitLabel={initial ? "Update weight" : "Save weight"} ariaLabel={`Weight of ${containerNumber}`}>
      {(err, values) => (
        <>
          <input type="hidden" name="shipmentId" value={shipmentId} />
          <input type="hidden" name="shipmentContainerId" value={shipmentContainerId} />
          <input type="hidden" name="vgmId" value={initial?.vgmId ?? ""} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              id={`${p}kg`}
              name="grossMassKg"
              label="Gross weight (kg)"
              inputMode="decimal"
              required
              defaultValue={values.grossMassKg ?? initial?.grossMassKg}
              error={err.grossMassKg}
            />
            <SelectField
              id={`${p}method`}
              name="method"
              label="Method"
              options={[
                { value: "method_1", label: "Method 1: weighed packed" },
                { value: "method_2", label: "Method 2: cargo + tare" },
              ]}
              defaultValue={values.method ?? initial?.method ?? "method_1"}
              error={err.method}
            />
            <TextField
              id={`${p}ticket`}
              name="weighbridgeTicket"
              label="Weighbridge ticket"
              maxLength={60}
              defaultValue={values.weighbridgeTicket ?? initial?.weighbridgeTicket}
              error={err.weighbridgeTicket}
            />
            <TextField id={`${p}on`} name="weighedOn" type="date" label="Weighed on" defaultValue={values.weighedOn ?? initial?.weighedOn} error={err.weighedOn} />
          </div>
        </>
      )}
    </ActionForm>
  );
}
