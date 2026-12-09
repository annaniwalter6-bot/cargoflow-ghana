import type { StatusTone } from "@/components/data/status-badge";

/**
 * Payment vocabulary. Mirrors the CHECK lists on `client_payments`
 * (supabase/migrations/20261209100200_finance_documents.sql; unit-tested).
 */
export const PAYMENT_METHODS = ["cash", "bank_transfer", "mobile_money", "cheque", "card"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  mobile_money: "Mobile money",
  cheque: "Cheque",
  card: "Card",
};

export const PAYMENT_STATUSES = ["recorded", "reversed"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = { recorded: "Recorded", reversed: "Reversed" };
export const PAYMENT_STATUS_TONES: Record<PaymentStatus, StatusTone> = { recorded: "success", reversed: "danger" };

export const paymentMethodLabel = (m: string) => PAYMENT_METHOD_LABELS[m as PaymentMethod] ?? m;
export const paymentStatusLabel = (s: string) => PAYMENT_STATUS_LABELS[s as PaymentStatus] ?? s;
export const paymentStatusTone = (s: string): StatusTone => PAYMENT_STATUS_TONES[s as PaymentStatus] ?? "neutral";

/** Invoices that can receive an allocation (the allocation trigger enforces this too). */
export const PAYABLE_INVOICE_STATUSES = ["issued", "partially_paid"] as const;

/**
 * Suggested deposit account (ledger system key) for a method and currency.
 * Only a default for the form; the database checks the account is a cash/bank/mobile money asset.
 */
export function suggestedDepositKey(method: string, currency: string): string {
  if (method === "cash") return "cash";
  if (method === "mobile_money") return "mobile_money";
  return currency === "USD" ? "bank_usd" : "bank_ghs";
}
