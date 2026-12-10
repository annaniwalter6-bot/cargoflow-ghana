import { z } from "zod";

import { CURRENCIES } from "@/lib/money";
import { optionalText, optionalUuid, requiredUuid, sanitizeSearch } from "@/features/shipments/schemas";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Positive amount with up to 2 decimals (commas allowed), kept as a decimal string. */
export const positiveAmount = z
  .string()
  .trim()
  .transform((v) => v.replace(/,/g, ""))
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 && Number(v) < 1e13, "Enter an amount above 0 (up to 2 decimals)")
  .transform((v) => {
    const [whole, frac = ""] = v.split(".");
    return `${whole}.${frac.padEnd(2, "0")}`;
  });

export const PAYMENT_MODES = ["paid", "owed"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const expenseSchema = z
  .object({
    shipmentId: optionalUuid,
    categoryId: requiredUuid("Choose a category"),
    description: z.string().trim().min(2, "Describe the expense").max(300, "Keep the description under 300 characters"),
    amount: positiveAmount,
    currency: z.enum(CURRENCIES, { message: "Choose GHS or USD" }),
    exchangeRate: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .refine((v) => v === null || (/^\d+(\.\d{1,6})?$/.test(v) && Number(v) > 0 && Number(v) < 1_000_000), "Enter a rate above 0 (up to 6 decimals)"),
    incurredOn: z
      .string()
      .trim()
      .refine((v) => DATE_RE.test(v) && !Number.isNaN(Date.parse(v)), "Enter the date of the expense"),
    paymentMode: z.enum(PAYMENT_MODES, { message: "Say whether it was paid or is owed" }),
    paidFromAccountId: optionalUuid,
    supplierId: optionalUuid,
    newSupplierName: optionalText(200, "Supplier name is too long"),
    isDisbursement: z
      .string()
      .optional()
      .transform((v) => v === "on" || v === "true"),
    reference: optionalText(100, "Keep the reference under 100 characters"),
  })
  .refine((v) => v.paymentMode !== "paid" || v.paidFromAccountId, { path: ["paidFromAccountId"], message: "Choose the account it was paid from" })
  .refine((v) => v.paymentMode !== "owed" || v.supplierId || v.newSupplierName, { path: ["supplierId"], message: "Choose the supplier it is owed to" })
  .refine((v) => !v.isDisbursement || v.shipmentId, { path: ["isDisbursement"], message: "A client disbursement must be linked to a shipment" });

export const reverseExpenseSchema = z.object({
  expenseId: requiredUuid("Expense not found"),
  shipmentId: optionalUuid,
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(500, "Keep the reason under 500 characters"),
});

export const EXPENSE_KINDS = ["shipment", "operating", "disbursement"] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];
export const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = {
  shipment: "Shipment cost",
  operating: "Operating cost",
  disbursement: "Client disbursement",
};

/** Which kind an expense is (same rule as the finance dashboard). */
export function expenseKind(e: { is_disbursement: boolean; shipment_id: string | null }): ExpenseKind {
  return e.is_disbursement ? "disbursement" : e.shipment_id ? "shipment" : "operating";
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export interface ExpenseListParams {
  q: string;
  kind: "" | ExpenseKind;
  status: "" | "recorded" | "reversed";
  shipmentId: string;
}

export function parseExpenseListParams(sp: Record<string, string | string[] | undefined>): ExpenseListParams {
  const kind = first(sp.kind);
  const status = first(sp.status);
  const shipmentId = first(sp.shipment);
  return {
    q: sanitizeSearch(first(sp.q)),
    kind: (EXPENSE_KINDS as readonly string[]).includes(kind) ? (kind as ExpenseKind) : "",
    status: status === "recorded" || status === "reversed" ? status : "",
    shipmentId: UUID_RE.test(shipmentId) ? shipmentId : "",
  };
}
