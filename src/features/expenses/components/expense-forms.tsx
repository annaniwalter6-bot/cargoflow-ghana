"use client";

import { useState } from "react";

import { ActionForm } from "@/components/forms/action-form";
import { FieldShell, SelectField, TextField } from "@/components/forms/form-controls";

import { createExpenseAction, reverseExpenseAction } from "../actions";

type Option = { value: string; label: string };
type CategoryOption = Option & { disbursement: boolean };

const todayGh = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Accra" });

/**
 * Records one expense. Linked to a shipment when `shipmentId` is given (case
 * file) or chosen from `shipments` (company-wide page). Posting to the ledger
 * happens in the database.
 */
export function ExpenseForm({
  shipmentId,
  shipments,
  categories,
  suppliers,
  accounts,
  fixedSupplier,
  submitLabel = "Record expense",
}: {
  shipmentId?: string;
  shipments?: Option[];
  categories: CategoryOption[];
  suppliers: Option[];
  accounts: Option[];
  /** On a supplier's page: the expense is a bill from this supplier (owed by default). */
  fixedSupplier?: { id: string; name: string };
  submitLabel?: string;
}) {
  const [mode, setMode] = useState<"paid" | "owed">(fixedSupplier ? "owed" : "paid");
  const [currency, setCurrency] = useState("GHS");
  const [disbursement, setDisbursement] = useState(false);
  const [linked, setLinked] = useState(Boolean(shipmentId));
  return (
    <ActionForm action={createExpenseAction} submitLabel={submitLabel} pendingLabel="Recording…" resetOnSuccess variant="default" ariaLabel={fixedSupplier ? `Record a bill from ${fixedSupplier.name}` : "Record an expense"}>
      {(err, values) => (
        <>
          {shipmentId ? (
            <input type="hidden" name="shipmentId" value={shipmentId} />
          ) : (
            <SelectField
              id="exp-shipment"
              name="shipmentId"
              label="Shipment"
              options={[{ value: "", label: "None (operating cost)" }, ...(shipments ?? [])]}
              defaultValue={values.shipmentId ?? ""}
              onChange={(e) => {
                setLinked(e.target.value !== "");
                if (e.target.value === "") setDisbursement(false);
              }}
              error={err.shipmentId}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              id="exp-category"
              name="categoryId"
              label="Category"
              required
              options={[{ value: "", label: "Choose…" }, ...categories.map((c) => ({ value: c.value, label: c.label }))]}
              defaultValue={values.categoryId ?? ""}
              onChange={(e) => {
                const cat = categories.find((c) => c.value === e.target.value);
                if (cat && (linked || shipmentId)) setDisbursement(cat.disbursement);
              }}
              error={err.categoryId}
            />
            <TextField id="exp-description" name="description" label="Description" required maxLength={300} defaultValue={values.description} error={err.description} wrapperClassName="lg:col-span-3" />
            <TextField id="exp-amount" name="amount" label="Amount" required inputMode="decimal" defaultValue={values.amount} error={err.amount} />
            <SelectField
              id="exp-currency"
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
                id="exp-rate"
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
            <TextField id="exp-date" name="incurredOn" type="date" label="Date" required defaultValue={values.incurredOn ?? todayGh()} error={err.incurredOn} />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-muted-foreground">Payment</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="inline-flex items-center gap-2">
                <input type="radio" name="paymentMode" value="paid" checked={mode === "paid"} onChange={() => setMode("paid")} />
                Paid now
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="radio" name="paymentMode" value="owed" checked={mode === "owed"} onChange={() => setMode("owed")} />
                {fixedSupplier ? `Owed to ${fixedSupplier.name} (a bill to pay later)` : "Owed to the supplier (pay later)"}
              </label>
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mode === "paid" ? (
              <SelectField
                id="exp-account"
                name="paidFromAccountId"
                label="Paid from"
                required
                options={[{ value: "", label: "Choose…" }, ...accounts]}
                defaultValue={values.paidFromAccountId ?? ""}
                error={err.paidFromAccountId}
              />
            ) : (
              <input type="hidden" name="paidFromAccountId" value="" />
            )}
            {fixedSupplier ? (
              <>
                <input type="hidden" name="supplierId" value={fixedSupplier.id} />
                <input type="hidden" name="newSupplierName" value="" />
              </>
            ) : (
              <>
                <SelectField
                  id="exp-supplier"
                  name="supplierId"
                  label={mode === "owed" ? "Supplier" : "Supplier (optional)"}
                  required={mode === "owed"}
                  options={[{ value: "", label: suppliers.length ? "Choose…" : "No suppliers yet" }, ...suppliers]}
                  defaultValue={values.supplierId ?? ""}
                  error={err.supplierId}
                />
                <TextField id="exp-new-supplier" name="newSupplierName" label="…or new supplier name" maxLength={200} defaultValue={values.newSupplierName} error={err.newSupplierName} />
              </>
            )}
            <TextField id="exp-reference" name="reference" label="Receipt / invoice reference" maxLength={100} defaultValue={values.reference} error={err.reference} />
          </div>
          {(linked || shipmentId) && (
            <FieldShell id="exp-disbursement" label="Paid on behalf of the client" error={err.isDisbursement}>
              <label className="flex items-start gap-2 text-sm">
                <input id="exp-disbursement" type="checkbox" name="isDisbursement" checked={disbursement} onChange={(e) => setDisbursement(e.target.checked)} className="mt-1" />
                <span>
                  Recoverable disbursement (e.g. duty paid for the client). It is charged back to the client and never counted as a cost or as revenue.
                </span>
              </label>
            </FieldShell>
          )}
        </>
      )}
    </ActionForm>
  );
}

/** Reverses a recorded expense with a reason (posts a correcting journal entry). */
export function ReverseExpenseForm({ expenseId, shipmentId, expenseNumber }: { expenseId: string; shipmentId?: string | null; expenseNumber: string }) {
  return (
    <ActionForm action={reverseExpenseAction} submitLabel="Reverse" pendingLabel="Reversing…" ariaLabel={`Reverse ${expenseNumber}`} className="flex flex-wrap items-end gap-2 space-y-0" submitClassName="h-8">
      {(err) => (
        <>
          <input type="hidden" name="expenseId" value={expenseId} />
          <input type="hidden" name="shipmentId" value={shipmentId ?? ""} />
          <TextField id={`rev-${expenseId}`} name="reason" label={`Reason to reverse ${expenseNumber}`} maxLength={500} error={err.reason} wrapperClassName="min-w-56 flex-1" />
        </>
      )}
    </ActionForm>
  );
}
