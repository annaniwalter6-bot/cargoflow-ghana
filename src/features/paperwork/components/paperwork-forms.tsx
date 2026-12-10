"use client";

import { useState } from "react";

import { ActionForm } from "@/components/forms/action-form";
import { SelectField, TextareaField, TextField } from "@/components/forms/form-controls";

import { savePaperworkAction, saveVgmAction } from "../actions";
import { BL_RELEASE_LABELS, BL_RELEASE_TYPES, VGM_METHOD_LABELS, VGM_METHODS, VGM_STATUSES, VGM_STATUS_LABELS } from "../constants";

export interface VgmValues {
  id: string;
  grossMassKg: string;
  method: string;
  weighbridgeTicket: string;
  weighedOn: string;
  signatoryName: string;
  status: string;
  submittedOn: string;
  rejectionReason: string;
  notes: string;
}

/** Documentation staff: weight, signatory and the shipping line's verification for one container. */
export function VgmForm({ shipmentId, shipmentContainerId, containerNumber, initial }: { shipmentId: string; shipmentContainerId: string; containerNumber: string; initial?: VgmValues }) {
  const p = `vgm-${shipmentContainerId}-`;
  const [status, setStatus] = useState(initial?.status ?? "draft");
  return (
    <ActionForm action={saveVgmAction} submitLabel="Save VGM" ariaLabel={`VGM of ${containerNumber}`}>
      {(err, values) => (
        <>
          <input type="hidden" name="shipmentId" value={shipmentId} />
          <input type="hidden" name="shipmentContainerId" value={shipmentContainerId} />
          <input type="hidden" name="id" value={initial?.id ?? ""} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField id={`${p}kg`} name="grossMassKg" label="Gross weight (kg)" inputMode="decimal" defaultValue={values.grossMassKg ?? initial?.grossMassKg} error={err.grossMassKg} />
            <SelectField
              id={`${p}method`}
              name="method"
              label="Method"
              options={[{ value: "", label: "Choose…" }, ...VGM_METHODS.map((m) => ({ value: m, label: VGM_METHOD_LABELS[m] }))]}
              defaultValue={values.method ?? initial?.method ?? ""}
              error={err.method}
            />
            <TextField id={`${p}ticket`} name="weighbridgeTicket" label="Weighbridge ticket" maxLength={60} defaultValue={values.weighbridgeTicket ?? initial?.weighbridgeTicket} error={err.weighbridgeTicket} />
            <TextField id={`${p}on`} name="weighedOn" type="date" label="Weighed on" defaultValue={values.weighedOn ?? initial?.weighedOn} error={err.weighedOn} />
            <TextField id={`${p}sign`} name="signatoryName" label="Signatory (shipper)" maxLength={120} defaultValue={values.signatoryName ?? initial?.signatoryName} error={err.signatoryName} />
            <SelectField
              id={`${p}status`}
              name="status"
              label="VGM status"
              options={VGM_STATUSES.map((s) => ({ value: s, label: VGM_STATUS_LABELS[s] }))}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              error={err.status}
            />
            <TextField id={`${p}sub`} name="submittedOn" type="date" label="Submitted on" defaultValue={values.submittedOn ?? initial?.submittedOn} error={err.submittedOn} />
          </div>
          {status === "rejected" ? (
            <TextField id={`${p}reason`} name="rejectionReason" label="Reason given by the shipping line" maxLength={500} defaultValue={values.rejectionReason ?? initial?.rejectionReason} error={err.rejectionReason} />
          ) : (
            <input type="hidden" name="rejectionReason" value="" />
          )}
          <TextField id={`${p}notes`} name="notes" label="Notes" maxLength={500} defaultValue={values.notes ?? initial?.notes} error={err.notes} />
        </>
      )}
    </ActionForm>
  );
}

export interface PaperworkValues {
  siSubmittedOn: string;
  siReference: string;
  draftBlReceivedOn: string;
  draftBlApprovedOn: string;
  blIssuedOn: string;
  blReleaseType: string;
  notes: string;
}

/** Shipping instruction and bill of lading dates for the case. */
export function PaperworkForm({ shipmentId, initial }: { shipmentId: string; initial?: PaperworkValues }) {
  return (
    <ActionForm action={savePaperworkAction} submitLabel="Save paperwork" ariaLabel="Shipping-line paperwork">
      {(err, values) => (
        <>
          <input type="hidden" name="shipmentId" value={shipmentId} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField id="pw-si" name="siSubmittedOn" type="date" label="Shipping instruction sent" defaultValue={values.siSubmittedOn ?? initial?.siSubmittedOn} error={err.siSubmittedOn} />
            <TextField id="pw-siref" name="siReference" label="SI reference" maxLength={60} defaultValue={values.siReference ?? initial?.siReference} error={err.siReference} />
            <TextField id="pw-draft" name="draftBlReceivedOn" type="date" label="Draft B/L received" defaultValue={values.draftBlReceivedOn ?? initial?.draftBlReceivedOn} error={err.draftBlReceivedOn} />
            <TextField id="pw-approved" name="draftBlApprovedOn" type="date" label="Draft B/L approved" defaultValue={values.draftBlApprovedOn ?? initial?.draftBlApprovedOn} error={err.draftBlApprovedOn} />
            <TextField id="pw-issued" name="blIssuedOn" type="date" label="Final B/L issued" defaultValue={values.blIssuedOn ?? initial?.blIssuedOn} error={err.blIssuedOn} />
            <SelectField
              id="pw-release"
              name="blReleaseType"
              label="B/L release"
              options={[{ value: "", label: "Not decided" }, ...BL_RELEASE_TYPES.map((t) => ({ value: t, label: BL_RELEASE_LABELS[t] }))]}
              defaultValue={values.blReleaseType ?? initial?.blReleaseType ?? ""}
              error={err.blReleaseType}
            />
          </div>
          <TextareaField id="pw-notes" name="notes" label="Notes" rows={2} defaultValue={values.notes ?? initial?.notes} error={err.notes} />
        </>
      )}
    </ActionForm>
  );
}
