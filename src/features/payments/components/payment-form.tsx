"use client";

import Link from "next/link";
import { useActionState, useMemo, useState, useTransition } from "react";
import { Loader2, Wand2 } from "lucide-react";

import { FormMessage, SelectField, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState } from "@/lib/forms";
import { CURRENCIES, addMoney, formatMoney, isCurrency, subtractMoney, toMinor, type Currency } from "@/lib/money";

import { recordPaymentAction } from "../actions";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, suggestedDepositKey } from "../constants";

export type Option = { value: string; label: string };
export type DepositOption = Option & { systemKey: string | null };
export type PayableInvoiceOption = {
  id: string;
  invoiceNumber: string;
  clientId: string;
  currency: string;
  dueDate: string | null;
  total: string;
  amountPaid: string;
  balanceDue: string;
  shipmentReference: string | null;
};

const MONEY_RE = /^\d+(\.\d{1,2})?$/;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d}T00:00:00Z`)) : "—");

/** Parses user input to a 2-dp decimal string, or null when it is not a valid amount. */
function asMoney(v: string): string | null {
  const s = v.trim().replace(/,/g, "");
  if (!MONEY_RE.test(s)) return null;
  const [w, f = ""] = s.split(".");
  return `${w}.${f.padEnd(2, "0")}`;
}
const minMoney = (a: string, b: string) => (toMinor(a) <= toMinor(b) ? a : b);
const positive = (a: string) => toMinor(a) > 0n;

type Row = { selected: boolean; amount: string };

export function PaymentForm({
  clients,
  invoices,
  accounts,
  submissionId,
  today,
  defaults,
}: {
  clients: Option[];
  invoices: PayableInvoiceOption[];
  accounts: DepositOption[];
  submissionId: string;
  today: string;
  defaults: { clientId?: string; invoiceId?: string; currency?: string };
}) {
  const [state, action, pending] = useActionState(recordPaymentAction, idleState);
  const [, startTransition] = useTransition();
  const err = state.fieldErrors ?? {};

  const [clientId, setClientId] = useState(defaults.clientId ?? "");
  const [currency, setCurrency] = useState<Currency>(isCurrency(defaults.currency) ? defaults.currency : "GHS");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bank_transfer");
  const accountFor = (m: string, c: string) => accounts.find((a) => a.systemKey === suggestedDepositKey(m, c))?.value ?? accounts[0]?.value ?? "";
  const [accountId, setAccountId] = useState(() => accountFor("bank_transfer", isCurrency(defaults.currency) ? defaults.currency : "GHS"));
  const [accountTouched, setAccountTouched] = useState(false);
  const [rows, setRows] = useState<Record<string, Row>>(() => {
    const pre = invoices.find((i) => i.id === defaults.invoiceId);
    return pre ? { [pre.id]: { selected: true, amount: pre.balanceDue } } : {};
  });
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);

  // Only invoices of the chosen client in the payment currency can be allocated (database rule).
  const eligible = useMemo(() => invoices.filter((i) => i.clientId === clientId && i.currency === currency), [invoices, clientId, currency]);
  const otherCurrency = useMemo(() => invoices.filter((i) => i.clientId === clientId && i.currency !== currency).length, [invoices, clientId, currency]);

  const paymentAmount = asMoney(amount);
  const selected = eligible.filter((i) => rows[i.id]?.selected);
  const applied = addMoney("0.00", ...selected.map((i) => asMoney(rows[i.id]?.amount ?? "") ?? "0.00"));
  const credit = paymentAmount ? subtractMoney(paymentAmount, applied) : null;
  const overApplied = credit !== null && toMinor(credit) < 0n;

  const updateMethodOrCurrency = (m: string, c: string) => {
    if (!accountTouched) setAccountId(accountFor(m, c));
  };

  const toggle = (inv: PayableInvoiceOption, on: boolean) =>
    setRows((r) => {
      if (!on) return { ...r, [inv.id]: { selected: false, amount: r[inv.id]?.amount ?? "" } };
      const left = paymentAmount ? subtractMoney(paymentAmount, applied) : inv.balanceDue;
      const suggestion = paymentAmount ? (positive(left) ? minMoney(left, inv.balanceDue) : inv.balanceDue) : inv.balanceDue;
      return { ...r, [inv.id]: { selected: true, amount: suggestion } };
    });

  /** Fills the payment across the eligible invoices, oldest due date first. */
  const applyOldestFirst = () => {
    if (!paymentAmount) return;
    let left = paymentAmount;
    const next: Record<string, Row> = {};
    for (const inv of eligible) {
      if (!positive(left)) break;
      const take = minMoney(left, inv.balanceDue);
      next[inv.id] = { selected: true, amount: take };
      left = subtractMoney(left, take);
    }
    setRows(next);
  };

  const allocationsJson = JSON.stringify(
    selected.map((i) => ({ invoiceId: i.id, amount: (rows[i.id]?.amount ?? "").trim() })),
  );
  const cur = (v: string) => formatMoney(v, currency);

  return (
    <form
      noValidate
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("allocations", allocationsJson);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="submissionId" value={submissionId} />

      <section aria-labelledby="pay-details" className="space-y-4">
        <h2 id="pay-details" className="text-sm font-semibold">Payment details</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField
            name="clientId"
            id="clientId"
            label="Client"
            required
            options={[{ value: "", label: "Choose a client" }, ...clients]}
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setRows({});
            }}
            error={err.clientId}
            wrapperClassName="sm:col-span-2 lg:col-span-1"
          />
          <TextField name="receivedOn" id="receivedOn" label="Date received" type="date" required defaultValue={state.values?.receivedOn ?? today} error={err.receivedOn} />
          <SelectField
            name="method"
            id="method"
            label="Payment method"
            required
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              updateMethodOrCurrency(e.target.value, currency);
            }}
            error={err.method}
          />
          <TextField
            name="amount"
            id="amount"
            label="Amount received"
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="tabular text-right"
            error={err.amount}
          />
          <SelectField
            name="currency"
            id="currency"
            label="Currency"
            required
            options={CURRENCIES.map((c) => ({ value: c, label: c }))}
            value={currency}
            onChange={(e) => {
              const c = e.target.value as Currency;
              setCurrency(c);
              setRows({});
              updateMethodOrCurrency(method, c);
            }}
            error={err.currency}
          />
          {currency !== "GHS" ? (
            <TextField
              name="exchangeRate"
              id="exchangeRate"
              label={`Exchange rate (GHS per ${currency})`}
              inputMode="decimal"
              placeholder="Latest recorded rate"
              defaultValue={state.values?.exchangeRate}
              hint="Leave blank to use the latest rate recorded on or before the payment date."
              error={err.exchangeRate}
            />
          ) : (
            <input type="hidden" name="exchangeRate" value="" />
          )}
          <SelectField
            name="depositAccountId"
            id="depositAccountId"
            label="Deposited to"
            required
            options={[{ value: "", label: "Choose an account" }, ...accounts]}
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              setAccountTouched(true);
            }}
            error={err.depositAccountId}
          />
          <TextField
            name="reference"
            id="reference"
            label="Transaction reference"
            maxLength={100}
            defaultValue={state.values?.reference}
            placeholder="Bank / MoMo transaction ID, cheque no."
            error={err.reference}
          />
          <TextareaField
            name="notes"
            id="notes"
            label="Description"
            rows={2}
            maxLength={1000}
            defaultValue={state.values?.notes}
            error={err.notes}
            wrapperClassName="sm:col-span-2 lg:col-span-3"
          />
        </div>
      </section>

      <section aria-labelledby="pay-alloc" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="pay-alloc" className="text-sm font-semibold">Apply to invoices</h2>
            <p className="text-xs text-muted-foreground">
              Issued {currency} invoices of this client with a balance. Pay one in full or in part; anything not applied stays as client credit.
            </p>
          </div>
          <Button type="button" variant="outline" className="h-8" onClick={applyOldestFirst} disabled={!paymentAmount || eligible.length === 0}>
            <Wand2 className="size-4" aria-hidden="true" />
            Apply oldest first
          </Button>
        </div>
        {err.allocations && (
          <p role="alert" className="text-xs font-medium text-danger">
            {err.allocations}
          </p>
        )}
        {!clientId ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Choose a client to see their unpaid invoices.</p>
        ) : eligible.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground" data-testid="no-payable-invoices">
            No unpaid {currency} invoices for this client.{" "}
            {otherCurrency > 0 ? `${otherCurrency} unpaid invoice${otherCurrency === 1 ? "" : "s"} in another currency.` : "The payment will be kept as client credit."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[44rem] text-sm" aria-label="Invoices to apply the payment to">
              <thead className="bg-muted/40">
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="w-10 px-3 py-2"><span className="sr-only">Apply</span></th>
                  <th scope="col" className="px-3 py-2 font-medium">Invoice</th>
                  <th scope="col" className="px-3 py-2 font-medium">Shipment</th>
                  <th scope="col" className="px-3 py-2 font-medium">Due</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Balance</th>
                  <th scope="col" className="w-40 px-3 py-2 text-right font-medium">Amount to apply</th>
                </tr>
              </thead>
              <tbody>
                {eligible.map((inv, i) => {
                  const row = rows[inv.id];
                  const e = err[`allocations.${selected.indexOf(inv)}.amount`];
                  return (
                    <tr key={inv.id} className="border-t" data-testid="payable-invoice">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={Boolean(row?.selected)}
                          onChange={(ev) => toggle(inv, ev.target.checked)}
                          aria-label={`Apply to ${inv.invoiceNumber}`}
                        />
                      </td>
                      <td className="tabular px-3 py-2 font-medium">{inv.invoiceNumber}</td>
                      <td className="tabular px-3 py-2 text-muted-foreground">{inv.shipmentReference ?? "—"}</td>
                      <td className="tabular px-3 py-2 whitespace-nowrap">{fmtDate(inv.dueDate)}</td>
                      <td className="tabular px-3 py-2 text-right whitespace-nowrap">{cur(inv.total)}</td>
                      <td className="tabular px-3 py-2 text-right font-medium whitespace-nowrap">{cur(inv.balanceDue)}</td>
                      <td className="px-3 py-2">
                        <input
                          inputMode="decimal"
                          className="h-8 w-full rounded-md border border-input bg-card px-2 text-right text-sm tabular outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:opacity-50"
                          value={row?.selected ? row.amount : ""}
                          disabled={!row?.selected}
                          onChange={(ev) => setRows((r) => ({ ...r, [inv.id]: { selected: true, amount: ev.target.value } }))}
                          aria-label={`Amount to apply to ${inv.invoiceNumber}`}
                          aria-invalid={Boolean(e) || undefined}
                          data-row={i}
                        />
                        {e && <span className="mt-1 block text-xs text-danger">{e}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <dl className="ml-auto grid w-full max-w-sm gap-1 rounded-lg border bg-muted/30 p-3 text-sm" aria-label="Payment summary">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Payment</dt>
            <dd className="tabular" data-testid="summary-payment">{paymentAmount ? cur(paymentAmount) : "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Applied to {selected.length} invoice{selected.length === 1 ? "" : "s"}</dt>
            <dd className="tabular" data-testid="summary-applied">{cur(applied)}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t pt-1 font-medium">
            <dt>{overApplied ? "Over-applied" : "Kept as client credit"}</dt>
            <dd className={overApplied ? "tabular text-danger" : "tabular"} data-testid="summary-credit">
              {credit ? cur(overApplied ? subtractMoney("0.00", credit) : credit) : "—"}
            </dd>
          </div>
        </dl>
      </section>

      <div className="space-y-3 border-t pt-5">
        {err.confirmDuplicate && (
          <label className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft/50 p-3 text-sm">
            <input
              type="checkbox"
              name="confirmDuplicate"
              value="1"
              className="mt-0.5 size-4 accent-primary"
              checked={confirmDuplicate}
              onChange={(e) => setConfirmDuplicate(e.target.checked)}
            />
            <span>This is a separate payment, not a duplicate. Record it anyway.</span>
          </label>
        )}
        <FormMessage state={state} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button asChild variant="ghost" className="h-9">
            <Link href="/payments">Cancel</Link>
          </Button>
          <Button type="submit" className="h-9" disabled={pending || overApplied}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {pending ? "Recording…" : "Record payment"}
          </Button>
        </div>
      </div>
    </form>
  );
}
