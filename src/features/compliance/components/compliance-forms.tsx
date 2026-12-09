"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

import { FormMessage, SelectField, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";

import {
  deleteDeclarationAction,
  deletePermitAction,
  saveClearanceAction,
  saveDeclarationAction,
  savePermitAction,
} from "../actions";
import {
  CLEARANCE_FIELDS,
  DECLARATION_STATUSES,
  DECLARATION_STATUS_LABELS,
  DECLARATION_TYPES,
  DECLARATION_TYPE_LABELS,
  PERMIT_DEFAULT_AGENCY,
  PERMIT_STATUSES,
  PERMIT_STATUS_LABELS,
  PERMIT_TYPES,
  PERMIT_TYPE_LABELS,
  type PermitType,
} from "../constants";

type Option = { value: string; label: string };
const opts = <T extends string>(values: readonly T[], labels: Record<T, string>): Option[] => values.map((v) => ({ value: v, label: labels[v] }));

/**
 * Submits with onSubmit + startTransition (React 19 would otherwise reset an
 * edit form to its first-render values after an action).
 */
function ActionForm({
  action,
  submitLabel,
  children,
  onDone,
  idPrefix,
}: {
  action: (fd: FormData) => Promise<ActionState>;
  submitLabel: string;
  children: (err: Record<string, string>) => ReactNode;
  onDone?: () => void;
  idPrefix: string;
}) {
  const [state, setState] = useState<ActionState>(idleState);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-3"
      noValidate
      id={`${idPrefix}form`}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        startTransition(async () => {
          const result = await action(fd);
          setState(result);
          if (result.status === "success") {
            onDone?.();
          }
        });
      }}
    >
      <FormMessage state={state} />
      {children(state.fieldErrors ?? {})}
      <Button type="submit" variant="outline" className="h-9" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------
export interface DeclarationValues {
  id: string;
  declarationType: string;
  declarationNumber: string;
  status: string;
  lodgedOn: string;
  assessedOn: string;
  dutyPaidOn: string;
  releasedOn: string;
  dutyReceiptReference: string;
  queryDetails: string;
  notes: string;
}

export function DeclarationForm({ shipmentId, direction, initial, onDone }: { shipmentId: string; direction: string; initial?: DeclarationValues; onDone?: () => void }) {
  const p = initial ? `decl-${initial.id}-` : "decl-new-";
  const [status, setStatus] = useState(initial?.status ?? "draft");
  return (
    <ActionForm action={saveDeclarationAction} submitLabel={initial ? "Save declaration" : "Add declaration"} onDone={onDone} idPrefix={p}>
      {(err) => (
        <>
          <input type="hidden" name="shipmentId" value={shipmentId} />
          <input type="hidden" name="id" value={initial?.id ?? ""} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              id={`${p}type`}
              name="declarationType"
              label="Type"
              options={opts(DECLARATION_TYPES, DECLARATION_TYPE_LABELS)}
              defaultValue={initial?.declarationType ?? (direction === "export" ? "export" : "import")}
              error={err.declarationType}
            />
            <TextField id={`${p}number`} name="declarationNumber" label="ICUMS declaration number" maxLength={60} defaultValue={initial?.declarationNumber} error={err.declarationNumber} />
            <SelectField
              id={`${p}status`}
              name="status"
              label="Status"
              options={opts(DECLARATION_STATUSES, DECLARATION_STATUS_LABELS)}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              error={err.status}
            />
            <TextField id={`${p}receipt`} name="dutyReceiptReference" label="Duty receipt reference" maxLength={60} defaultValue={initial?.dutyReceiptReference} error={err.dutyReceiptReference} />
            <TextField id={`${p}lodged`} name="lodgedOn" type="date" label="Lodged on" defaultValue={initial?.lodgedOn} error={err.lodgedOn} />
            <TextField id={`${p}assessed`} name="assessedOn" type="date" label="Assessed on" defaultValue={initial?.assessedOn} error={err.assessedOn} />
            <TextField id={`${p}paid`} name="dutyPaidOn" type="date" label="Duty paid on" defaultValue={initial?.dutyPaidOn} error={err.dutyPaidOn} />
            <TextField id={`${p}released`} name="releasedOn" type="date" label="Released on" defaultValue={initial?.releasedOn} error={err.releasedOn} />
          </div>
          {status === "query" || initial?.queryDetails ? (
            <TextareaField id={`${p}query`} name="queryDetails" label="Query from customs" rows={2} defaultValue={initial?.queryDetails} error={err.queryDetails} />
          ) : (
            <input type="hidden" name="queryDetails" value="" />
          )}
          <TextareaField id={`${p}notes`} name="notes" label="Notes" rows={2} defaultValue={initial?.notes} error={err.notes} />
          <p className="text-xs text-muted-foreground">Dates fill in automatically when you move the status forward. No amounts are recorded here.</p>
        </>
      )}
    </ActionForm>
  );
}

// ---------------------------------------------------------------------------
// Permits
// ---------------------------------------------------------------------------
export interface PermitValues {
  id: string;
  permitType: string;
  description: string;
  issuingAgency: string;
  permitNumber: string;
  status: string;
  appliedOn: string;
  issuedOn: string;
  expiresOn: string;
  documentId: string;
  notes: string;
}

export function PermitForm({ shipmentId, documents, initial, onDone }: { shipmentId: string; documents: Option[]; initial?: PermitValues; onDone?: () => void }) {
  const p = initial ? `permit-${initial.id}-` : "permit-new-";
  const [type, setType] = useState<PermitType>((initial?.permitType as PermitType) ?? "fda");
  const [agency, setAgency] = useState(initial?.issuingAgency ?? PERMIT_DEFAULT_AGENCY.fda);
  return (
    <ActionForm action={savePermitAction} submitLabel={initial ? "Save permit" : "Add permit"} onDone={onDone} idPrefix={p}>
      {(err) => (
        <>
          <input type="hidden" name="shipmentId" value={shipmentId} />
          <input type="hidden" name="id" value={initial?.id ?? ""} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              id={`${p}type`}
              name="permitType"
              label="Permit or certificate"
              options={opts(PERMIT_TYPES, PERMIT_TYPE_LABELS)}
              value={type}
              onChange={(e) => {
                const next = e.target.value as PermitType;
                setType(next);
                if (!initial) setAgency(PERMIT_DEFAULT_AGENCY[next]);
              }}
              error={err.permitType}
            />
            <TextField
              id={`${p}agency`}
              name="issuingAgency"
              label="Issuing agency"
              maxLength={120}
              value={agency}
              onChange={(e) => setAgency(e.target.value)}
              error={err.issuingAgency}
            />
            <TextField id={`${p}number`} name="permitNumber" label="Permit number" maxLength={60} defaultValue={initial?.permitNumber} error={err.permitNumber} />
            <SelectField id={`${p}status`} name="status" label="Status" options={opts(PERMIT_STATUSES, PERMIT_STATUS_LABELS)} defaultValue={initial?.status ?? "required"} error={err.status} />
            <TextField id={`${p}applied`} name="appliedOn" type="date" label="Applied on" defaultValue={initial?.appliedOn} error={err.appliedOn} />
            <TextField id={`${p}issued`} name="issuedOn" type="date" label="Issued on" defaultValue={initial?.issuedOn} error={err.issuedOn} />
            <TextField id={`${p}expires`} name="expiresOn" type="date" label="Expires on" defaultValue={initial?.expiresOn} error={err.expiresOn} />
            <SelectField
              id={`${p}doc`}
              name="documentId"
              label="Copy of the permit"
              options={[{ value: "", label: documents.length ? "None" : "No documents on this case" }, ...documents]}
              defaultValue={initial?.documentId ?? ""}
              error={err.documentId}
            />
          </div>
          <TextField
            id={`${p}desc`}
            name="description"
            label={type === "other" ? "Which permit?" : "Details (optional)"}
            required={type === "other"}
            maxLength={200}
            defaultValue={initial?.description}
            error={err.description}
          />
          <TextareaField id={`${p}notes`} name="notes" label="Notes" rows={2} defaultValue={initial?.notes} error={err.notes} />
        </>
      )}
    </ActionForm>
  );
}

// ---------------------------------------------------------------------------
// Release dates
// ---------------------------------------------------------------------------
export function ClearanceForm({ shipmentId, direction, values }: { shipmentId: string; direction: "import" | "export"; values: Record<string, string> }) {
  return (
    <ActionForm action={saveClearanceAction} submitLabel="Save release dates" idPrefix="clearance-">
      {(err) => (
        <>
          <input type="hidden" name="shipmentId" value={shipmentId} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {CLEARANCE_FIELDS[direction].map(([key, text]) => (
              <TextField key={key} id={`clearance-${key}`} name={key} type="date" label={text} defaultValue={values[key] ?? ""} error={err[key]} />
            ))}
          </div>
          <TextareaField id="clearance-notes" name="notes" label="Notes" rows={2} defaultValue={values.notes ?? ""} error={err.notes} />
        </>
      )}
    </ActionForm>
  );
}

// ---------------------------------------------------------------------------
// Edit toggle and remove button
// ---------------------------------------------------------------------------
function EditToggle({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="basis-full">
      {open ? (
        <div className="mt-2 space-y-2 rounded-md border bg-muted/30 p-3">
          {children(() => setOpen(false))}
          <Button type="button" variant="ghost" className="h-8 text-xs" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setOpen(true)} aria-label={label}>
          Edit
        </Button>
      )}
    </div>
  );
}

export function RemoveRecordButton({ kind, id, shipmentId, label }: { kind: "declaration" | "permit"; id: string; shipmentId: string; label: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const run = () => {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("shipmentId", shipmentId);
    startTransition(async () => {
      const r = await (kind === "declaration" ? deleteDeclarationAction(fd) : deletePermitAction(fd));
      if (r.status === "error") setError(r.message ?? "Could not remove.");
    });
  };
  if (!confirming) {
    return (
      <Button type="button" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => setConfirming(true)} aria-label={`Remove ${label}`}>
        Remove
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Button type="button" variant="destructive" className="h-7 px-2 text-xs" disabled={pending} onClick={run}>
        Confirm remove
      </Button>
      <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setConfirming(false)}>
        Keep
      </Button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

export function EditDeclarationToggle({ label, shipmentId, direction, initial }: { label: string; shipmentId: string; direction: string; initial: DeclarationValues }) {
  return (
    <EditToggle label={label}>
      {(close) => <DeclarationForm shipmentId={shipmentId} direction={direction} initial={initial} onDone={close} />}
    </EditToggle>
  );
}

export function EditPermitToggle({ label, shipmentId, documents, initial }: { label: string; shipmentId: string; documents: Option[]; initial: PermitValues }) {
  return (
    <EditToggle label={label}>
      {(close) => <PermitForm shipmentId={shipmentId} documents={documents} initial={initial} onDone={close} />}
    </EditToggle>
  );
}
