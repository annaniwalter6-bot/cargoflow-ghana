"use client";

import { useState } from "react";

import { ActionForm } from "@/components/forms/action-form";
import { SelectField, TextField, TextareaField } from "@/components/forms/form-controls";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/features/payments/constants";

import { recordSupplierPaymentAction, reverseSupplierPaymentAction, saveSupplierAction, setSupplierActiveAction } from "../actions";
import { SUPPLIER_TYPES, SUPPLIER_TYPE_LABELS } from "../constants";

type Option = { value: string; label: string };

export interface SupplierValues {
  id: string;
  name: string;
  supplierType: string;
  phone: string;
  email: string;
  tin: string;
  address: string;
  paymentTermsDays: string;
  notes: string;
}

const typeOptions = SUPPLIER_TYPES.map((t) => ({ value: t, label: SUPPLIER_TYPE_LABELS[t] }));
const todayGh = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Accra" });

/** Add a supplier (no `initial`) or edit one. */
export function SupplierForm({ initial }: { initial?: SupplierValues }) {
  const p = initial ? `sup-${initial.id}-` : "sup-new-";
  return (
    <ActionForm
      action={saveSupplierAction}
      submitLabel={initial ? "Save supplier" : "Add supplier"}
      pendingLabel="Saving…"
      resetOnSuccess={!initial}
      variant={initial ? "outline" : "default"}
      ariaLabel={initial ? `Edit ${initial.name}` : "Add a supplier"}
    >
      {(err, values) => (
        <>
          {initial && <input type="hidden" name="supplierId" value={initial.id} />}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField id={`${p}name`} name="name" label="Name" required maxLength={200} defaultValue={values.name ?? initial?.name} error={err.name} wrapperClassName="lg:col-span-2" />
            <SelectField id={`${p}type`} name="supplierType" label="Type" options={typeOptions} defaultValue={values.supplierType ?? initial?.supplierType ?? "other"} error={err.supplierType} />
            <TextField
              id={`${p}terms`}
              name="paymentTermsDays"
              label="Payment terms (days)"
              inputMode="numeric"
              placeholder="e.g. 30"
              hint="Bills fall due this many days after their date."
              defaultValue={values.paymentTermsDays ?? initial?.paymentTermsDays}
              error={err.paymentTermsDays}
            />
            <TextField id={`${p}phone`} name="phone" label="Phone" maxLength={40} defaultValue={values.phone ?? initial?.phone} error={err.phone} />
            <TextField id={`${p}email`} name="email" type="email" label="Email" maxLength={254} defaultValue={values.email ?? initial?.email} error={err.email} />
            <TextField id={`${p}tin`} name="tin" label="TIN" maxLength={40} defaultValue={values.tin ?? initial?.tin} error={err.tin} />
            <TextField id={`${p}address`} name="address" label="Address" maxLength={500} defaultValue={values.address ?? initial?.address} error={err.address} />
          </div>
          {initial && <TextareaField id={`${p}notes`} name="notes" label="Notes" maxLength={1000} rows={2} defaultValue={values.notes ?? initial.notes} error={err.notes} />}
        </>
      )}
    </ActionForm>
  );
}

export function SupplierActiveToggle({ supplierId, active }: { supplierId: string; active: boolean }) {
  return (
    <ActionForm action={setSupplierActiveAction} submitLabel={active ? "Make inactive" : "Reactivate"} pendingLabel="Saving…" ariaLabel={active ? "Make supplier inactive" : "Reactivate supplier"} className="space-y-2" submitClassName="h-8">
      {() => (
        <>
          <input type="hidden" name="supplierId" value={supplierId} />
          <input type="hidden" name="active" value={active ? "false" : "true"} />
        </>
      )}
    </ActionForm>
  );
}

/**
 * Records a payment to the supplier. `submissionId` (new on every page load)
 * makes a double submission harmless.
 */
export function SupplierPaymentForm({
  supplierId,
  submissionId,
  accounts,
  suggestedAmount,
}: {
  supplierId: string;
  submissionId: string;
  accounts: Option[];
  suggestedAmount?: string;
}) {
  const [currency, setCurrency] = useState("GHS");
  return (
    <ActionForm action={recordSupplierPaymentAction} submitLabel="Record payment" pendingLabel="Recording…" resetOnSuccess variant="default" ariaLabel="Pay this supplier">
      {(err, values) => (
        <>
          <input type="hidden" name="supplierId" value={supplierId} />
          <input type="hidden" name="submissionId" value={submissionId} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField id="sp-amount" name="amount" label="Amount" required inputMode="decimal" defaultValue={values.amount ?? suggestedAmount} error={err.amount} />
            <SelectField
              id="sp-currency"
              name="currency"
              label="Currency"
              options={[
                { value: "GHS", label: "GHS" },
                { value: "USD", label: "USD" },
              ]}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              error={err.currency}
            />
            {currency === "USD" ? (
              <TextField
                id="sp-rate"
                name="exchangeRate"
                label="Rate (GHS per USD)"
                inputMode="decimal"
                hint="Leave blank to use the rate recorded for that date."
                defaultValue={values.exchangeRate}
                error={err.exchangeRate}
              />
            ) : (
              <input type="hidden" name="exchangeRate" value="" />
            )}
            <TextField id="sp-date" name="paidOn" type="date" label="Paid on" required defaultValue={values.paidOn ?? todayGh()} error={err.paidOn} />
            <SelectField
              id="sp-method"
              name="method"
              label="Method"
              required
              options={[{ value: "", label: "Choose…" }, ...PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))]}
              defaultValue={values.method ?? ""}
              error={err.method}
            />
            <SelectField
              id="sp-account"
              name="paidFromAccountId"
              label="Paid from"
              required
              options={[{ value: "", label: "Choose…" }, ...accounts]}
              defaultValue={values.paidFromAccountId ?? ""}
              error={err.paidFromAccountId}
            />
            <TextField id="sp-reference" name="reference" label="Reference" maxLength={100} placeholder="Cheque / transfer no." defaultValue={values.reference} error={err.reference} />
            <TextField id="sp-notes" name="notes" label="Note" maxLength={1000} defaultValue={values.notes} error={err.notes} />
          </div>
        </>
      )}
    </ActionForm>
  );
}

export function ReverseSupplierPaymentForm({ paymentId, supplierId, paymentNumber }: { paymentId: string; supplierId: string; paymentNumber: string }) {
  return (
    <ActionForm
      action={reverseSupplierPaymentAction}
      submitLabel="Reverse"
      pendingLabel="Reversing…"
      ariaLabel={`Reverse ${paymentNumber}`}
      className="flex flex-wrap items-end gap-2 space-y-0"
      submitClassName="h-8"
    >
      {(err) => (
        <>
          <input type="hidden" name="paymentId" value={paymentId} />
          <input type="hidden" name="supplierId" value={supplierId} />
          <TextField id={`rsp-${paymentId}`} name="reason" label={`Reason to reverse ${paymentNumber}`} maxLength={500} error={err.reason} wrapperClassName="min-w-56 flex-1" />
        </>
      )}
    </ActionForm>
  );
}
