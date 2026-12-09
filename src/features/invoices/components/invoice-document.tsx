import { addMoney, formatMoney, isCurrency, type Currency } from "@/lib/money";
import { cn } from "@/lib/utils";

import {
  ITEM_TYPE_SHORT,
  TAX_COMPONENTS,
  TAX_COMPONENT_LABELS,
  moneyString,
  type ItemType,
  type TaxComponent,
} from "../constants";
import type { InvoiceLine, InvoiceRecord, InvoiceTaxRow } from "../queries";

/**
 * Read-only invoice building blocks shared by the detail, edit and preview
 * screens. Every figure comes from the database (generated columns and the
 * tax triggers); the UI only formats them and groups the per-line tax rows.
 */
export function currencyOf(code: string): Currency {
  return isCurrency(code) ? code : "GHS";
}

export function money(value: number | string | null | undefined, currency: Currency): string {
  return formatMoney(moneyString(value), currency);
}

const qtyFmt = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 3 });
const rateFmt = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 3 });

export type TaxSummaryRow = { component: TaxComponent | string; rate: number; amount: string };

/** Groups the database's per-line tax rows by component and rate (no tax is recalculated here). */
export function summariseTaxes(taxes: InvoiceTaxRow[]): TaxSummaryRow[] {
  const groups = new Map<string, TaxSummaryRow>();
  for (const t of taxes) {
    const key = `${t.component}|${t.rate}`;
    const prev = groups.get(key);
    groups.set(key, {
      component: t.component,
      rate: Number(t.rate),
      amount: prev ? addMoney(prev.amount, moneyString(t.amount)) : moneyString(t.amount),
    });
  }
  const order = (c: string) => {
    const i = (TAX_COMPONENTS as readonly string[]).indexOf(c);
    return i === -1 ? 99 : i;
  };
  return [...groups.values()].sort((a, b) => order(a.component) - order(b.component) || b.rate - a.rate);
}

export function taxComponentLabel(component: string, rate: number): string {
  const name = TAX_COMPONENT_LABELS[component as TaxComponent] ?? component.toUpperCase();
  return `${name} (${rateFmt.format(rate)}%)`;
}

export function InvoiceLinesTable({
  lines,
  taxes,
  taxCodes,
  currency,
  className,
}: {
  lines: InvoiceLine[];
  taxes: InvoiceTaxRow[];
  taxCodes: Record<string, { code: string; name: string }>;
  currency: Currency;
  className?: string;
}) {
  const byLine = new Map<string, InvoiceTaxRow[]>();
  for (const t of taxes) byLine.set(t.item_id, [...(byLine.get(t.item_id) ?? []), t]);

  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[40rem] text-sm" aria-label="Invoice lines">
        <thead>
          <tr className="border-b text-left text-xs font-medium text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-medium">Description</th>
            <th scope="col" className="py-2 pr-3 font-medium">Type</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Qty</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Unit price</th>
            <th scope="col" className="py-2 pr-3 font-medium">Tax</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Tax amount</th>
            <th scope="col" className="py-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const code = l.tax_code_id ? taxCodes[l.tax_code_id] : undefined;
            const parts = byLine.get(l.id) ?? [];
            return (
              <tr key={l.id} className="border-b align-top last:border-0" data-testid="invoice-line">
                <td className="py-2.5 pr-3">{l.description}</td>
                <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{ITEM_TYPE_SHORT[l.item_type as ItemType] ?? l.item_type}</td>
                <td className="tabular py-2.5 pr-3 text-right">{qtyFmt.format(Number(l.quantity))}</td>
                <td className="tabular py-2.5 pr-3 text-right whitespace-nowrap">{money(l.unit_price, currency)}</td>
                <td className="py-2.5 pr-3">
                  {code ? code.name : <span className="text-muted-foreground">No tax</span>}
                  {parts.length > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {summariseTaxes(parts)
                        .map((p) => taxComponentLabel(p.component, p.rate))
                        .join(" · ")}
                    </span>
                  )}
                </td>
                <td className="tabular py-2.5 pr-3 text-right whitespace-nowrap">{money(l.tax_amount, currency)}</td>
                <td className="tabular py-2.5 text-right font-medium whitespace-nowrap">{money(l.amount, currency)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TotalRow({ label, value, strong, testId }: { label: string; value: string; strong?: boolean; testId?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-6 py-1", strong && "border-t pt-2 text-[0.9375rem] font-semibold")}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular text-right" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

export function InvoiceTotals({
  invoice,
  taxes,
  currency,
  showPayments = true,
}: {
  invoice: Pick<InvoiceRecord, "subtotal_services" | "subtotal_disbursements" | "tax_total" | "total" | "amount_paid" | "balance_due">;
  taxes: InvoiceTaxRow[];
  currency: Currency;
  showPayments?: boolean;
}) {
  const breakdown = summariseTaxes(taxes).filter((t) => Number(t.amount) !== 0 || t.rate !== 0);
  return (
    <dl className="text-sm" aria-label="Invoice totals">
      <TotalRow label="Services subtotal" value={money(invoice.subtotal_services, currency)} testId="subtotal-services" />
      <TotalRow label="Disbursements (recoverable, no tax)" value={money(invoice.subtotal_disbursements, currency)} testId="subtotal-disbursements" />
      {breakdown.map((t) => (
        <TotalRow
          key={`${t.component}-${t.rate}`}
          label={taxComponentLabel(t.component, t.rate)}
          value={formatMoney(t.amount, currency)}
          testId={`tax-${t.component}`}
        />
      ))}
      <TotalRow label="Total tax" value={money(invoice.tax_total, currency)} testId="tax-total" />
      <TotalRow label="Grand total" value={money(invoice.total, currency)} strong testId="grand-total" />
      {showPayments && (
        <>
          <TotalRow label="Amount paid" value={money(invoice.amount_paid, currency)} testId="amount-paid" />
          <TotalRow label="Outstanding balance" value={money(invoice.balance_due, currency)} testId="balance-due" />
        </>
      )}
    </dl>
  );
}
