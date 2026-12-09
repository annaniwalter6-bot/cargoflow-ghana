"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";

import { FormMessage, SelectField, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";
import { CURRENCIES } from "@/lib/money";

import {
  addInvoiceLineAction,
  createInvoiceAction,
  deleteInvoiceLineAction,
  updateInvoiceAction,
  updateInvoiceLineAction,
} from "../actions";
import { ITEM_TYPE_LABELS, ITEM_TYPES, type ItemType } from "../constants";
import { MAX_LINES } from "../schemas";

export interface Option {
  value: string;
  label: string;
}
export interface ShipmentOption extends Option {
  clientId: string;
}

const CURRENCY_LABELS: Record<(typeof CURRENCIES)[number], string> = { GHS: "GHS — Ghana cedi", USD: "USD — US dollar" };
const CURRENCY_OPTIONS: Option[] = CURRENCIES.map((c) => ({ value: c, label: CURRENCY_LABELS[c] }));
const ITEM_TYPE_OPTIONS: Option[] = ITEM_TYPES.map((t) => ({ value: t, label: ITEM_TYPE_LABELS[t] }));
const DUE_HINT = "Optional. Left blank, it is set from the client's credit terms when the invoice is issued.";
const CALC_NOTE = "Line amounts, VAT, NHIL, GETFund and totals are calculated by the system when you save.";

function shipmentChoices(shipments: ShipmentOption[], clientId: string): Option[] {
  return [
    { value: "", label: clientId ? "— No shipment —" : "Choose a client first" },
    ...shipments.filter((s) => s.clientId === clientId),
  ];
}

const taxChoices = (taxCodes: Option[]): Option[] => [{ value: "", label: "No tax" }, ...taxCodes];

function PendingButton({ pending, children, pendingLabel, ...props }: { pending: boolean; children: ReactNode; pendingLabel?: string } & Omit<ComponentProps<typeof Button>, "children">) {
  return (
    <Button disabled={pending} aria-disabled={pending} {...props}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {pending ? (pendingLabel ?? children) : children}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Header fields (shared by create and edit)
// ---------------------------------------------------------------------------
function HeaderFields({
  clients,
  shipments,
  state,
  initial,
  idPrefix = "",
}: {
  clients: Option[];
  shipments: ShipmentOption[];
  state: ActionState;
  initial: { clientId: string; shipmentId: string; currency: string; dueDate: string; notes: string };
  idPrefix?: string;
}) {
  const [clientId, setClientId] = useState(initial.clientId);
  const [shipmentId, setShipmentId] = useState(initial.shipmentId);
  const err = state.fieldErrors ?? {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField
        name="clientId"
        id={`${idPrefix}clientId`}
        label="Client"
        required
        options={[{ value: "", label: "Choose a client" }, ...clients]}
        value={clientId}
        onChange={(e) => {
          setClientId(e.target.value);
          setShipmentId("");
        }}
        error={err.clientId}
      />
      <SelectField
        name="shipmentId"
        id={`${idPrefix}shipmentId`}
        label="Shipment"
        options={shipmentChoices(shipments, clientId)}
        value={shipmentId}
        onChange={(e) => setShipmentId(e.target.value)}
        disabled={!clientId}
        error={err.shipmentId}
      />
      <SelectField
        name="currency"
        id={`${idPrefix}currency`}
        label="Currency"
        required
        options={CURRENCY_OPTIONS}
        defaultValue={initial.currency}
        error={err.currency}
      />
      <TextField name="dueDate" id={`${idPrefix}dueDate`} label="Due date" type="date" defaultValue={initial.dueDate} hint={DUE_HINT} error={err.dueDate} />
      <TextareaField
        name="notes"
        id={`${idPrefix}notes`}
        label="Notes"
        rows={3}
        maxLength={2000}
        defaultValue={initial.notes}
        error={err.notes}
        wrapperClassName="sm:col-span-2"
        hint="Shown on the invoice (e.g. payment instructions or the bill of lading number)."
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Create a draft with several lines
// ---------------------------------------------------------------------------
type DraftLine = { key: number; itemType: ItemType; description: string; quantity: string; unitPrice: string; taxCodeId: string };

export function NewInvoiceForm({
  clients,
  shipments,
  taxCodes,
  defaultTaxCodeId,
  defaults,
}: {
  clients: Option[];
  shipments: ShipmentOption[];
  taxCodes: Option[];
  defaultTaxCodeId: string;
  defaults: { clientId?: string; shipmentId?: string };
}) {
  const [state, action, pending] = useActionState(createInvoiceAction, idleState);
  const [, startTransition] = useTransition();
  const [nextKey, setNextKey] = useState(2);
  const blank = (key: number): DraftLine => ({ key, itemType: "service", description: "", quantity: "1", unitPrice: "", taxCodeId: defaultTaxCodeId });
  const [lines, setLines] = useState<DraftLine[]>([blank(1)]);
  const err = state.fieldErrors ?? {};

  const update = (key: number, patch: Partial<DraftLine>) =>
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (next.itemType === "disbursement") next.taxCodeId = "";
        else if (patch.itemType === "service" && l.itemType !== "service") next.taxCodeId = defaultTaxCodeId;
        return next;
      }),
    );

  return (
    // Submitted manually (not via the `action` prop) so a failed save keeps every line the user typed.
    <form
      noValidate
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set(
          "lines",
          JSON.stringify(lines.map((l) => ({ itemType: l.itemType, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, taxCodeId: l.taxCodeId }))),
        );
        startTransition(() => action(fd));
      }}
    >
      <section aria-labelledby="inv-details" className="space-y-4">
        <h2 id="inv-details" className="text-sm font-semibold">Invoice details</h2>
        <HeaderFields
          clients={clients}
          shipments={shipments}
          state={state}
          initial={{
            clientId: state.values?.clientId ?? defaults.clientId ?? "",
            shipmentId: state.values?.shipmentId ?? defaults.shipmentId ?? "",
            currency: state.values?.currency || "GHS",
            dueDate: state.values?.dueDate ?? "",
            notes: state.values?.notes ?? "",
          }}
        />
      </section>

      <section aria-labelledby="inv-lines" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="inv-lines" className="text-sm font-semibold">Line items</h2>
            <p className="text-xs text-muted-foreground">{CALC_NOTE}</p>
          </div>
          <span className="text-xs text-muted-foreground tabular">{lines.length} {lines.length === 1 ? "line" : "lines"}</span>
        </div>
        {err.lines && (
          <p role="alert" className="text-xs font-medium text-danger">
            {err.lines}
          </p>
        )}
        <ol className="space-y-3">
          {lines.map((l, i) => {
            const n = i + 1;
            const e = (f: string) => err[`lines.${i}.${f}`];
            const idp = `nl-${l.key}`;
            return (
              <li key={l.key} className="rounded-lg border bg-card p-3 sm:p-4" data-testid="draft-line">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">Line {n}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-7 px-2 text-muted-foreground"
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    aria-label={`Remove line ${n}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Remove</span>
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6.5rem_9rem_minmax(0,11rem)]">
                  <SelectField
                    name={`${idp}-type`}
                    id={`${idp}-type`}
                    label="Type"
                    options={ITEM_TYPE_OPTIONS}
                    value={l.itemType}
                    onChange={(ev) => update(l.key, { itemType: ev.target.value as ItemType })}
                    aria-label={`Type, line ${n}`}
                    error={e("itemType")}
                  />
                  <TextField
                    name={`${idp}-desc`}
                    id={`${idp}-desc`}
                    label="Description"
                    value={l.description}
                    maxLength={300}
                    onChange={(ev) => update(l.key, { description: ev.target.value })}
                    aria-label={`Description, line ${n}`}
                    error={e("description")}
                  />
                  <TextField
                    name={`${idp}-qty`}
                    id={`${idp}-qty`}
                    label="Quantity"
                    inputMode="decimal"
                    value={l.quantity}
                    onChange={(ev) => update(l.key, { quantity: ev.target.value })}
                    aria-label={`Quantity, line ${n}`}
                    className="tabular text-right"
                    error={e("quantity")}
                  />
                  <TextField
                    name={`${idp}-price`}
                    id={`${idp}-price`}
                    label="Unit price"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={l.unitPrice}
                    onChange={(ev) => update(l.key, { unitPrice: ev.target.value })}
                    aria-label={`Unit price, line ${n}`}
                    className="tabular text-right"
                    error={e("unitPrice")}
                  />
                  <SelectField
                    name={`${idp}-tax`}
                    id={`${idp}-tax`}
                    label="Tax treatment"
                    options={taxChoices(taxCodes)}
                    value={l.itemType === "disbursement" ? "" : l.taxCodeId}
                    disabled={l.itemType === "disbursement"}
                    onChange={(ev) => update(l.key, { taxCodeId: ev.target.value })}
                    aria-label={`Tax treatment, line ${n}`}
                    error={e("taxCodeId")}
                  />
                </div>
              </li>
            );
          })}
        </ol>
        {lines.length === 0 && (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            No lines yet. You can save an empty draft and add lines later.
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-9"
          disabled={lines.length >= MAX_LINES}
          onClick={() => {
            setLines((ls) => [...ls, blank(nextKey)]);
            setNextKey((k) => k + 1);
          }}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add line
        </Button>
      </section>

      <div className="space-y-3 border-t pt-5">
        <FormMessage state={state} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button asChild variant="ghost" className="h-9">
            <Link href="/invoices">Cancel</Link>
          </Button>
          <PendingButton type="submit" className="h-9" pending={pending} pendingLabel="Saving…">
            Save draft
          </PendingButton>
        </div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Edit a draft's header
// ---------------------------------------------------------------------------
export function InvoiceHeaderForm({
  invoice,
  clients,
  shipments,
}: {
  invoice: { id: string; clientId: string; shipmentId: string; currency: string; dueDate: string; notes: string };
  clients: Option[];
  shipments: ShipmentOption[];
}) {
  const [state, action, pending] = useActionState(updateInvoiceAction, idleState);
  const [, startTransition] = useTransition();
  // Keyed on the stored values: after a save the fields show exactly what is stored (see CLAUDE.md, React 19 form reset).
  const savedKey = [invoice.clientId, invoice.shipmentId, invoice.currency, invoice.dueDate, invoice.notes].join("|");
  const shown = state.status === "error" && state.values ? state.values : null;
  return (
    <form
      key={savedKey}
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="invoiceId" value={invoice.id} />
      <HeaderFields
        clients={clients}
        shipments={shipments}
        state={state}
        idPrefix="h-"
        initial={{
          clientId: shown?.clientId ?? invoice.clientId,
          shipmentId: shown?.shipmentId ?? invoice.shipmentId,
          currency: shown?.currency || invoice.currency,
          dueDate: shown?.dueDate ?? invoice.dueDate,
          notes: shown?.notes ?? invoice.notes,
        }}
      />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <PendingButton type="submit" className="h-9" pending={pending} pendingLabel="Saving…">
          Save details
        </PendingButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Add / edit one line of a saved draft
// ---------------------------------------------------------------------------
export interface StoredLine {
  id: string;
  itemType: ItemType;
  description: string;
  quantity: string;
  unitPrice: string;
  taxCodeId: string;
}

function LineFields({
  idp,
  n,
  taxCodes,
  initial,
  state,
}: {
  idp: string;
  n: string;
  taxCodes: Option[];
  initial: Omit<StoredLine, "id">;
  state: ActionState;
}) {
  const [itemType, setItemType] = useState<ItemType>(initial.itemType);
  const err = state.fieldErrors ?? {};
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6.5rem_9rem_minmax(0,11rem)]">
      <SelectField
        name="itemType"
        id={`${idp}-type`}
        label="Type"
        options={ITEM_TYPE_OPTIONS}
        value={itemType}
        onChange={(e) => setItemType(e.target.value as ItemType)}
        aria-label={`Type, ${n}`}
        error={err.itemType}
      />
      <TextField name="description" id={`${idp}-desc`} label="Description" maxLength={300} defaultValue={initial.description} aria-label={`Description, ${n}`} error={err.description} />
      <TextField name="quantity" id={`${idp}-qty`} label="Quantity" inputMode="decimal" defaultValue={initial.quantity} aria-label={`Quantity, ${n}`} className="tabular text-right" error={err.quantity} />
      <TextField name="unitPrice" id={`${idp}-price`} label="Unit price" inputMode="decimal" placeholder="0.00" defaultValue={initial.unitPrice} aria-label={`Unit price, ${n}`} className="tabular text-right" error={err.unitPrice} />
      {itemType === "disbursement" ? (
        <SelectField name="taxCodeId" id={`${idp}-tax`} label="Tax treatment" options={[{ value: "", label: "No tax (disbursement)" }]} value="" disabled aria-label={`Tax treatment, ${n}`} error={err.taxCodeId} />
      ) : (
        <SelectField name="taxCodeId" id={`${idp}-tax`} label="Tax treatment" options={taxChoices(taxCodes)} defaultValue={initial.taxCodeId} aria-label={`Tax treatment, ${n}`} error={err.taxCodeId} />
      )}
    </div>
  );
}

export function InvoiceLineForm({
  invoiceId,
  line,
  index,
  taxCodes,
  summary,
}: {
  invoiceId: string;
  line: StoredLine;
  index: number;
  taxCodes: Option[];
  /** Database-calculated amount/tax for the stored line (shown beside the inputs). */
  summary: ReactNode;
}) {
  const [state, action, pending] = useActionState(updateInvoiceLineAction, idleState);
  const [, startTransition] = useTransition();
  const n = `line ${index}`;
  const savedKey = [line.itemType, line.description, line.quantity, line.unitPrice, line.taxCodeId].join("|");
  const shown = state.status === "error" && state.values ? (state.values as Partial<Omit<StoredLine, "id">>) : null;
  return (
    <form
      key={savedKey}
      noValidate
      className="space-y-3"
      data-testid="invoice-line-editor"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="lineId" value={line.id} />
      <LineFields
        idp={`l-${line.id.slice(0, 8)}`}
        n={n}
        taxCodes={taxCodes}
        state={state}
        initial={{
          itemType: (shown?.itemType as ItemType | undefined) ?? line.itemType,
          description: shown?.description ?? line.description,
          quantity: shown?.quantity ?? line.quantity,
          unitPrice: shown?.unitPrice ?? line.unitPrice,
          taxCodeId: shown?.taxCodeId ?? line.taxCodeId,
        }}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-muted-foreground">{summary}</div>
        <div className="flex gap-2">
          <PendingButton type="submit" variant="outline" className="h-8" pending={pending} aria-label={`Save ${n}`}>
            Save line
          </PendingButton>
        </div>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function DeleteLineButton({ invoiceId, lineId, index }: { invoiceId: string; lineId: string; index: number }) {
  const [state, action, pending] = useActionState(deleteInvoiceLineAction, idleState);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="lineId" value={lineId} />
      <PendingButton type="submit" variant="ghost" className="h-8 px-2 text-danger hover:text-danger" pending={pending} aria-label={`Remove line ${index}`}>
        <Trash2 className="size-4" aria-hidden="true" />
        <span>Remove</span>
      </PendingButton>
      {state.status === "error" && (
        <p role="alert" className="text-xs font-medium text-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}

export function AddLineForm({ invoiceId, taxCodes, defaultTaxCodeId }: { invoiceId: string; taxCodes: Option[]; defaultTaxCodeId: string }) {
  const [state, action, pending] = useActionState(addInvoiceLineAction, idleState);
  const [, startTransition] = useTransition();
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    // Adjusting state during render (React-recommended): a new key after each successful add clears the fields.
    setSeen(state);
    if (state.status === "success") setRound((r) => r + 1);
  }
  const shown = state.status === "error" && state.values ? (state.values as Partial<Omit<StoredLine, "id">>) : null;
  return (
    <form
      key={round}
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <LineFields
        idp="new-line"
        n="new line"
        taxCodes={taxCodes}
        state={state}
        initial={{
          itemType: (shown?.itemType as ItemType | undefined) ?? "service",
          description: shown?.description ?? "",
          quantity: shown?.quantity ?? "1",
          unitPrice: shown?.unitPrice ?? "",
          taxCodeId: shown?.taxCodeId ?? defaultTaxCodeId,
        }}
      />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <PendingButton type="submit" className="h-9" pending={pending} pendingLabel="Adding…">
          <Plus className="size-4" aria-hidden="true" />
          Add line
        </PendingButton>
      </div>
    </form>
  );
}
