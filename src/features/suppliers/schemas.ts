import { z } from "zod";

import { positiveAmount } from "@/features/expenses/schemas";
import { PAYMENT_METHODS } from "@/features/payments/constants";
import { optionalText, requiredUuid } from "@/features/shipments/schemas";
import { CURRENCIES } from "@/lib/money";

import { SUPPLIER_TYPES } from "./constants";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const supplierSchema = z.object({
  name: z.string().trim().min(2, "Enter the supplier's name").max(200, "Keep the name under 200 characters"),
  supplierType: z.enum(SUPPLIER_TYPES, { message: "Choose a type" }),
  phone: optionalText(40, "Phone is too long"),
  email: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v.toLowerCase()))
    .refine((v) => v === null || (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && v.length <= 254), "Enter a valid email address"),
  tin: optionalText(40, "TIN is too long"),
  address: optionalText(500, "Address is too long"),
  paymentTermsDays: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{1,3}$/.test(v) && Number(v) <= 365), "Enter days between 0 and 365")
    .transform((v) => (v === "" ? null : Number(v))),
  notes: optionalText(1000, "Notes are too long"),
});

export const supplierPaymentSchema = z.object({
  supplierId: requiredUuid("Choose the supplier"),
  submissionId: requiredUuid("Reload the page and try again"),
  paidOn: z
    .string()
    .trim()
    .refine((v) => DATE_RE.test(v) && !Number.isNaN(Date.parse(v)), "Enter the payment date"),
  amount: positiveAmount,
  currency: z.enum(CURRENCIES, { message: "Choose GHS or USD" }),
  exchangeRate: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || (/^\d+(\.\d{1,6})?$/.test(v) && Number(v) > 0 && Number(v) < 1_000_000), "Enter a rate above 0 (up to 6 decimals)"),
  method: z.enum(PAYMENT_METHODS, { message: "Choose how it was paid" }),
  paidFromAccountId: requiredUuid("Choose the account it was paid from"),
  reference: optionalText(100, "Keep the reference under 100 characters"),
  notes: optionalText(1000, "Notes are too long"),
});

export const reverseSupplierPaymentSchema = z.object({
  paymentId: requiredUuid("Payment not found"),
  supplierId: requiredUuid("Supplier not found"),
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(500, "Keep the reason under 500 characters"),
});
