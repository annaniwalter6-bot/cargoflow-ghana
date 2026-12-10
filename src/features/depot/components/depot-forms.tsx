"use client";

import { ActionForm } from "@/components/forms/action-form";
import { SelectField, TextField } from "@/components/forms/form-controls";
import { CONTAINER_EVENT_LABELS, CONTAINER_SIZE_LABELS, CONTAINER_SIZE_TYPES, type Direction } from "@/features/shipments/constants";

import { recordDepotContainerAction, recordWeighingAction } from "../actions";
import { DEFAULT_DEPOT_EVENT, DEPOT_EVENTS } from "../constants";

const sizeOptions = [
  { value: "", label: "Choose…" },
  ...CONTAINER_SIZE_TYPES.map((s) => ({ value: s, label: CONTAINER_SIZE_LABELS[s] })),
];
const eventOptions = [{ value: "", label: "No movement yet" }, ...DEPOT_EVENTS.map((e) => ({ value: e, label: CONTAINER_EVENT_LABELS[e] }))];

/** Phone-first container entry for one case. Clears itself after each container. */
export function DepotEntryForm({ shipmentId, direction, defaultSize }: { shipmentId: string; direction: Direction; defaultSize?: string }) {
  return (
    <ActionForm
      action={recordDepotContainerAction}
      submitLabel="Record container"
      pendingLabel="Recording…"
      resetOnSuccess
      variant="default"
      submitClassName="h-11 w-full sm:w-auto"
      ariaLabel="Record a container"
    >
      {(err, values) => (
        <>
          <input type="hidden" name="shipmentId" value={shipmentId} />
          <TextField
            id="depot-number"
            name="containerNumber"
            label="Container number"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="e.g. MSCU1234566"
            maxLength={15}
            className="h-11 font-mono text-base uppercase tracking-wider"
            defaultValue={values.containerNumber}
            error={err.containerNumber}
            hint="4 letters and 7 digits, as painted on the door. The check digit is verified."
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              id="depot-size"
              name="sizeType"
              label="Size and type"
              required
              options={sizeOptions}
              defaultValue={values.sizeType ?? defaultSize ?? ""}
              className="h-11"
              error={err.sizeType}
            />
            <TextField
              id="depot-seal"
              name="sealNumber"
              label="Seal number"
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={40}
              className="h-11 uppercase"
              defaultValue={values.sealNumber}
              error={err.sealNumber}
            />
            <SelectField
              id="depot-event"
              name="eventType"
              label="Movement"
              options={eventOptions}
              defaultValue={values.eventType ?? DEFAULT_DEPOT_EVENT[direction]}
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
              defaultValue={values.location}
              error={err.location}
            />
          </div>
          <TextField id="depot-notes" name="notes" label="Note" maxLength={500} defaultValue={values.notes} error={err.notes} />
        </>
      )}
    </ActionForm>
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
