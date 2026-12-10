"use client";

import Link from "next/link";
import { useActionState, useRef, useState, useTransition } from "react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";

import {
  addMilestoneAction,
  changeShipmentStatusAction,
  createShipmentAction,
  linkContainerAction,
  recordContainerEventAction,
  registerDocumentAction,
  unlinkContainerAction,
  updateMilestoneAction,
  updateShipmentAction,
  voidContainerEventAction,
} from "../actions";
import {
  ALLOWED_DOCUMENT_TYPES,
  CONTAINER_EVENT_LABELS,
  CONTAINER_EVENT_TYPES,
  CONTAINER_SIZE_LABELS,
  CONTAINER_SIZE_TYPES,
  DIRECTION_LABELS,
  DOCUMENT_BUCKET,
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
  INCOTERMS,
  LOAD_TYPE_LABELS,
  LOAD_TYPES,
  MAX_DOCUMENT_BYTES,
  MILESTONE_STATUS_LABELS,
  MILESTONE_STATUSES,
  PRIORITIES,
  PRIORITY_LABELS,
  QUANTITY_UNITS,
  SHIPMENT_STATUS_LABELS,
  STATUSES_REQUIRING_NOTE,
  type Direction,
  type ShipmentStatus,
} from "../constants";

export interface Option {
  value: string;
  label: string;
}

const withBlank = (options: Option[], blank = "— None —"): Option[] => [{ value: "", label: blank }, ...options];

// ---------------------------------------------------------------------------
// Create / edit shipment
// ---------------------------------------------------------------------------
export interface ShipmentFormDefaults {
  direction?: string;
  clientId?: string;
  loadType?: string;
  priority?: string;
  bookingReference?: string;
  commodity?: string;
  quantity?: string;
  quantityUnit?: string;
  grossWeightKg?: string;
  volumeCbm?: string;
  shippingLineId?: string;
  vesselScheduleId?: string;
  vesselName?: string;
  voyageNumber?: string;
  portOfLoading?: string;
  portOfDischarge?: string;
  finalDestination?: string;
  shipmentDate?: string;
  etd?: string;
  eta?: string;
  ata?: string;
  incoterm?: string;
  billOfLadingNo?: string;
  assignedTo?: string;
  internalNotes?: string;
}

export function ShipmentForm({
  mode,
  shipmentId,
  defaults,
  directions,
  clients,
  shippingLines,
  staff,
  schedules,
}: {
  mode: "create" | "edit";
  shipmentId?: string;
  defaults: ShipmentFormDefaults;
  /** Directions the user may book (create only). */
  directions: Direction[];
  clients: Option[];
  shippingLines: Option[];
  staff: Option[];
  schedules: Option[];
}) {
  const [state, action] = useActionState(mode === "create" ? createShipmentAction : updateShipmentAction, idleState);
  const v = { ...defaults, ...(state.values ?? {}) } as ShipmentFormDefaults;
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-6" noValidate>
      {shipmentId && <input type="hidden" name="shipmentId" value={shipmentId} />}
      <FormMessage state={state} />

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold">Booking</legend>
        {mode === "create" ? (
          <SelectField
            name="direction"
            label="Direction"
            required
            options={directions.map((d) => ({ value: d, label: DIRECTION_LABELS[d] }))}
            defaultValue={v.direction ?? directions[0]}
            error={e.direction}
          />
        ) : (
          <TextField name="directionDisplay" label="Direction" value={DIRECTION_LABELS[(v.direction as Direction) ?? "import"]} readOnly disabled />
        )}
        <SelectField name="clientId" label="Client" required options={withBlank(clients, "Choose a client")} defaultValue={v.clientId ?? ""} error={e.clientId} />
        <SelectField name="loadType" label="Load type" required options={LOAD_TYPES.map((t) => ({ value: t, label: LOAD_TYPE_LABELS[t] }))} defaultValue={v.loadType ?? "fcl"} error={e.loadType} />
        <SelectField name="priority" label="Priority" required options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} defaultValue={v.priority ?? "normal"} error={e.priority} />
        <TextField name="bookingReference" label="Booking reference" maxLength={60} defaultValue={v.bookingReference} error={e.bookingReference} hint="Shipping line booking number." />
        <TextField name="shipmentDate" label="Shipment date" type="date" defaultValue={v.shipmentDate} error={e.shipmentDate} />
        <SelectField name="assignedTo" label="Assigned staff" options={withBlank(staff, "Unassigned")} defaultValue={v.assignedTo ?? ""} error={e.assignedTo} />
        <SelectField name="incoterm" label="Incoterm" options={withBlank(INCOTERMS.map((i) => ({ value: i, label: i })))} defaultValue={v.incoterm ?? ""} error={e.incoterm} />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="mb-2 text-sm font-semibold">Cargo</legend>
        <TextField name="commodity" label="Commodity" required maxLength={300} defaultValue={v.commodity} error={e.commodity} wrapperClassName="sm:col-span-2 lg:col-span-4" />
        <TextField name="quantity" label="Quantity" inputMode="numeric" defaultValue={v.quantity} error={e.quantity} />
        <SelectField name="quantityUnit" label="Unit" options={withBlank(QUANTITY_UNITS.map((u) => ({ value: u, label: u[0]!.toUpperCase() + u.slice(1) })))} defaultValue={v.quantityUnit ?? ""} error={e.quantityUnit} />
        <TextField name="grossWeightKg" label="Gross weight (kg)" inputMode="decimal" defaultValue={v.grossWeightKg} error={e.grossWeightKg} />
        <TextField name="volumeCbm" label="Volume (m³)" inputMode="decimal" defaultValue={v.volumeCbm} error={e.volumeCbm} />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold">Carriage</legend>
        <SelectField name="shippingLineId" label="Shipping line" options={withBlank(shippingLines)} defaultValue={v.shippingLineId ?? ""} error={e.shippingLineId} />
        <SelectField
          name="vesselScheduleId"
          label="Vessel schedule"
          options={withBlank(schedules, "Not linked")}
          defaultValue={v.vesselScheduleId ?? ""}
          error={e.vesselScheduleId}
          wrapperClassName="lg:col-span-2"
        />
        <TextField name="vesselName" label="Vessel" maxLength={100} defaultValue={v.vesselName} error={e.vesselName} hint="Filled from the schedule when linked." />
        <TextField name="voyageNumber" label="Voyage" maxLength={40} defaultValue={v.voyageNumber} error={e.voyageNumber} />
        <TextField name="billOfLadingNo" label="Bill of lading no." maxLength={60} defaultValue={v.billOfLadingNo} error={e.billOfLadingNo} />
        <TextField name="portOfLoading" label="Port of loading" maxLength={100} defaultValue={v.portOfLoading} error={e.portOfLoading} />
        <TextField name="portOfDischarge" label="Port of discharge" maxLength={100} defaultValue={v.portOfDischarge} error={e.portOfDischarge} />
        <TextField name="finalDestination" label="Final destination" maxLength={150} defaultValue={v.finalDestination} error={e.finalDestination} />
        <TextField name="etd" label="ETD" type="date" defaultValue={v.etd} error={e.etd} />
        <TextField name="eta" label="ETA" type="date" defaultValue={v.eta} error={e.eta} />
        <TextField name="ata" label="Actual arrival" type="date" defaultValue={v.ata} error={e.ata} />
      </fieldset>

      <TextareaField name="internalNotes" label="Internal notes" maxLength={2000} rows={3} defaultValue={v.internalNotes} error={e.internalNotes} hint="Staff only — never shown to the client." />

      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pendingLabel="Saving…">{mode === "create" ? "Create booking" : "Save changes"}</SubmitButton>
        <Button asChild variant="ghost" className="h-9">
          <Link href={shipmentId ? `/shipments/${shipmentId}` : "/shipments"}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Operational status
// ---------------------------------------------------------------------------
export function StatusControl({ shipmentId, next }: { shipmentId: string; next: ShipmentStatus[] }) {
  const [state, action, pending] = useActionState(changeShipmentStatusAction, idleState);
  const [target, setTarget] = useState<string>(next[0] ?? "");
  const [note, setNote] = useState("");
  const [, startTransition] = useTransition();
  if (next.length === 0) return <p className="text-sm text-muted-foreground">This shipment is closed; its status can no longer change.</p>;
  // After a successful change the allowed list changes; fall back to its first entry.
  const effective = next.includes(target as ShipmentStatus) ? target : (next[0] ?? "");
  const needsNote = (STATUSES_REQUIRING_NOTE as readonly string[]).includes(effective);
  // Submitted manually (not via the form `action` prop) so React does not reset
  // the chosen status and note after a validation error.
  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <FormMessage state={state} />
      <SelectField
        name="toStatus"
        label="Change status to"
        options={next.map((s) => ({ value: s, label: SHIPMENT_STATUS_LABELS[s] }))}
        value={effective}
        onChange={(ev) => setTarget(ev.target.value)}
        error={state.fieldErrors?.toStatus}
      />
      <TextareaField
        name="note"
        label={needsNote ? "Reason (required)" : "Note (optional)"}
        rows={2}
        maxLength={500}
        required={needsNote}
        value={note}
        onChange={(ev) => setNote(ev.target.value)}
        error={state.fieldErrors?.note}
      />
      <Button type="submit" variant="outline" className="h-9" disabled={pending}>
        {pending ? "Updating…" : "Update status"}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Milestones
// ---------------------------------------------------------------------------
export interface MilestoneRow {
  id: string;
  name: string;
  isRequired: boolean;
  status: string;
  responsibleId: string | null;
  dueOn: string | null;
  notes: string | null;
}

export function MilestoneEditor({
  shipmentId,
  milestone,
  staff,
  canManage,
}: {
  shipmentId: string;
  milestone: MilestoneRow;
  staff: Option[];
  canManage: boolean;
}) {
  const [state, action, pending] = useActionState(updateMilestoneAction, idleState);
  const [, startTransition] = useTransition();
  const statuses = MILESTONE_STATUSES.filter((s) => s !== "not_applicable" || !milestone.isRequired);
  const idp = `m-${milestone.id.slice(0, 8)}`;
  // Submitted manually: with the form `action` prop React 19 resets the fields
  // to their first-render defaults after saving, so a later save of the same
  // row (e.g. adding a note) silently re-submitted the old status. The key
  // remounts the fields whenever the saved values change, so they always show
  // what is stored.
  const savedKey = [milestone.status, milestone.responsibleId ?? "", milestone.dueOn ?? "", milestone.notes ?? ""].join("|");
  return (
    <form
      key={savedKey}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,12rem)_minmax(0,10rem)_minmax(0,1fr)_auto] sm:items-end"
      noValidate
    >
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <input type="hidden" name="milestoneId" value={milestone.id} />
      <SelectField
        name="status"
        label="Status"
        id={`${idp}-status`}
        options={statuses.map((s) => ({ value: s, label: MILESTONE_STATUS_LABELS[s] }))}
        defaultValue={milestone.status}
        aria-label={`Status of ${milestone.name}`}
      />
      {canManage ? (
        <>
          <SelectField name="responsibleId" id={`${idp}-responsible`} label="Responsible" options={withBlank(staff, "Nobody")} defaultValue={milestone.responsibleId ?? ""} aria-label={`Responsible for ${milestone.name}`} />
          <TextField name="dueOn" id={`${idp}-due`} label="Due" type="date" defaultValue={milestone.dueOn ?? ""} aria-label={`Due date of ${milestone.name}`} />
        </>
      ) : (
        <>
          <input type="hidden" name="responsibleId" value={milestone.responsibleId ?? ""} />
          <input type="hidden" name="dueOn" value={milestone.dueOn ?? ""} />
          <span className="hidden sm:block" />
          <span className="hidden sm:block" />
        </>
      )}
      <TextField name="notes" id={`${idp}-notes`} label="Notes" maxLength={1000} defaultValue={milestone.notes ?? ""} aria-label={`Notes for ${milestone.name}`} />
      <Button type="submit" variant="outline" className="h-9" disabled={pending} aria-label={`Save ${milestone.name}`}>
        {pending ? "…" : "Save"}
      </Button>
      {state.status !== "idle" && (
        <div className="sm:col-span-5">
          <FormMessage state={state} />
        </div>
      )}
    </form>
  );
}

export function AddMilestoneForm({ shipmentId }: { shipmentId: string }) {
  const [state, action] = useActionState(addMilestoneAction, idleState);
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <TextField name="name" label="Add a milestone to this shipment" maxLength={120} error={state.fieldErrors?.name} wrapperClassName="flex-1" />
      <label className="flex h-9 items-center gap-2 text-sm">
        <input type="checkbox" name="isRequired" className="size-4" /> Required
      </label>
      <SubmitButton variant="outline" pendingLabel="Adding…">
        Add milestone
      </SubmitButton>
      {state.status !== "idle" && <FormMessage state={state} />}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------
export function LinkContainerForm({ shipmentId, shippingLines }: { shipmentId: string; shippingLines: Option[] }) {
  const [state, action] = useActionState(linkContainerAction, idleState);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-3" noValidate key={state.status === "success" ? state.message : "form"}>
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TextField name="containerNumber" label="Container number" required maxLength={15} defaultValue={v.containerNumber} error={e.containerNumber} hint="e.g. MSCU1234566 (ISO 6346)" className="uppercase" />
        <SelectField name="sizeType" label="Size / type" required options={CONTAINER_SIZE_TYPES.map((t) => ({ value: t, label: `${t} — ${CONTAINER_SIZE_LABELS[t]}` }))} defaultValue={v.sizeType ?? "40HC"} error={e.sizeType} />
        <SelectField name="shippingLineId" label="Shipping line" options={withBlank(shippingLines)} defaultValue={v.shippingLineId ?? ""} />
        <TextField name="sealNumber" label="Seal number" maxLength={40} defaultValue={v.sealNumber} error={e.sealNumber} />
        <TextField name="demurrageFreeDays" label="Demurrage free days" inputMode="numeric" defaultValue={v.demurrageFreeDays} error={e.demurrageFreeDays} />
        <TextField name="detentionFreeDays" label="Detention free days" inputMode="numeric" defaultValue={v.detentionFreeDays} error={e.detentionFreeDays} />
      </div>
      <SubmitButton variant="outline" pendingLabel="Adding…">
        Add container
      </SubmitButton>
    </form>
  );
}

export function UnlinkContainerForm({ shipmentId, shipmentContainerId, containerNumber }: { shipmentId: string; shipmentContainerId: string; containerNumber: string }) {
  const [state, action] = useActionState(unlinkContainerAction, idleState);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <input type="hidden" name="shipmentContainerId" value={shipmentContainerId} />
      <Button type="submit" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" aria-label={`Remove ${containerNumber} from shipment`}>
        Remove
      </Button>
      {state.status === "error" && <span role="alert" className="text-xs text-danger">{state.message}</span>}
    </form>
  );
}

function nowGhanaLocal(): string {
  return new Date().toISOString().slice(0, 16);
}

export function ContainerEventForm({ shipmentId, containerId, containerNumber, suggested }: { shipmentId: string; containerId: string; containerNumber: string; suggested?: string }) {
  const [state, action] = useActionState(recordContainerEventAction, idleState);
  const [defaultTime] = useState(nowGhanaLocal);
  return (
    <form action={action} className="space-y-2" noValidate>
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <input type="hidden" name="containerId" value={containerId} />
      <div className="grid gap-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end">
        <SelectField
          name="eventType"
          label="Movement"
          id={`ev-${containerId.slice(0, 8)}`}
          options={CONTAINER_EVENT_TYPES.map((t) => ({ value: t, label: CONTAINER_EVENT_LABELS[t] }))}
          defaultValue={suggested ?? CONTAINER_EVENT_TYPES[0]}
          aria-label={`Movement for ${containerNumber}`}
        />
        <TextField name="occurredAt" id={`at-${containerId.slice(0, 8)}`} label="Date & time (GMT)" type="datetime-local" defaultValue={defaultTime} error={state.fieldErrors?.occurredAt} aria-label={`Time of movement for ${containerNumber}`} />
        <TextField name="location" id={`loc-${containerId.slice(0, 8)}`} label="Location" maxLength={150} aria-label={`Location for ${containerNumber}`} />
        <SubmitButton variant="outline" pendingLabel="…" aria-label={`Record movement for ${containerNumber}`}>
          Record
        </SubmitButton>
      </div>
      {state.status !== "idle" && <FormMessage state={state} />}
    </form>
  );
}

export function VoidEventForm({ shipmentId, eventId }: { shipmentId: string; eventId: number }) {
  const [state, action] = useActionState(voidContainerEventAction, idleState);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="ghost" className="h-6 px-1.5 text-xs text-muted-foreground" onClick={() => setOpen(true)}>
        Void
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <input type="hidden" name="eventId" value={eventId} />
      <input name="reason" aria-label="Reason for voiding" placeholder="Reason" maxLength={300} className="h-7 rounded-md border px-2 text-xs" />
      <Button type="submit" variant="outline" className="h-7 px-2 text-xs">
        Confirm void
      </Button>
      {state.status === "error" && <span role="alert" className="text-xs text-danger">{state.fieldErrors?.reason ?? state.message}</span>}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Documents: upload straight to private Storage (RLS), then register
// ---------------------------------------------------------------------------
function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_");
  return cleaned.slice(-120) || "file";
}

export function DocumentUploadForm({ companyId, shipmentId, milestones }: { companyId: string; shipmentId: string; milestones: Option[] }) {
  const [state, setState] = useState<ActionState>(idleState);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    const title = String(data.get("title") ?? "").trim();
    if (!(file instanceof File) || file.size === 0) return setState({ status: "error", message: "Choose a file to upload." });
    if (file.size > MAX_DOCUMENT_BYTES) return setState({ status: "error", message: "Files must be 20 MB or smaller." });
    if (!(ALLOWED_DOCUMENT_TYPES as readonly string[]).includes(file.type)) {
      return setState({ status: "error", message: "Upload a PDF, image, Word, Excel or CSV file." });
    }
    startTransition(async () => {
      const path = `${companyId}/${shipmentId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const supabase = createBrowserSupabase();
      const upload = await supabase.storage.from(DOCUMENT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (upload.error) {
        setState({ status: "error", message: "The file could not be uploaded. You may not have permission." });
        return;
      }
      const result = await registerDocumentAction({
        shipmentId,
        milestoneId: String(data.get("milestoneId") ?? ""),
        documentType: String(data.get("documentType") ?? ""),
        title: title || file.name,
        storagePath: path,
        fileName: file.name.slice(0, 255),
        contentType: file.type,
        sizeBytes: file.size,
        clientVisible: data.get("clientVisible") === "on",
      });
      setState(result);
      if (result.status === "success") formRef.current?.reset();
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField name="documentType" label="Document type" options={DOCUMENT_TYPES.map((t) => ({ value: t, label: DOCUMENT_TYPE_LABELS[t] }))} defaultValue="bill_of_lading" />
        <TextField name="title" label="Title" maxLength={200} />
        <SelectField name="milestoneId" label="Supports milestone" options={withBlank(milestones, "None")} defaultValue="" />
        <div className="space-y-1.5">
          <label htmlFor="file" className="text-[0.8125rem] font-medium">
            File
          </label>
          <input id="file" name="file" type="file" accept={ALLOWED_DOCUMENT_TYPES.join(",")} className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-2 file:py-1 file:text-sm" />
        </div>
      </div>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" name="clientVisible" defaultChecked className="mt-0.5 size-4 accent-primary" />
        <span>
          <span className="font-medium">Client can see this document</span>
          <span className="block text-xs text-muted-foreground">Untick for internal papers, such as supplier cost notes. You can change this later.</span>
        </span>
      </label>
      <Button type="submit" variant="outline" className="h-9" disabled={pending}>
        {pending ? "Uploading…" : "Upload document"}
      </Button>
    </form>
  );
}
