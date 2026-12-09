import { z } from "zod";

import { CURRENCIES, addMoney, toMinor } from "@/lib/money";
import { optionalText, requiredUuid, sanitizeSearch } from "@/features/shipments/schemas";

import { PAYMENT_METHODS, PAYMENT_STATUSES, type PaymentMethod, type PaymentStatus } from "./constants";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_ALLOCATIONS = 100;

/** Positive amount with up to 2 decimals (commas allowed), kept as a decimal string. */
const positiveMoney = (message: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/,/g, ""))
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 && Number(v) < 1e13, message)
    .transform((v) => {
      const [whole, frac = ""] = v.split(".");
      return `${whole}.${frac.padEnd(2, "0")}`;
    });

export const allocationSchema = z.object({
  invoiceId: z.string().regex(UUID_RE, "Choose an invoice"),
  amount: positiveMoney("Enter an amount above 0 (up to 2 decimals)"),
});
export type AllocationInput = z.infer<typeof allocationSchema>;

export const allocationsSchema = z
  .array(allocationSchema)
  .max(MAX_ALLOCATIONS, `At most ${MAX_ALLOCATIONS} invoices per payment`)
  .refine((list) => new Set(list.map((a) => a.invoiceId)).size === list.length, "Each invoice can be selected only once");

export const paymentSchema = z
  .object({
    clientId: requiredUuid("Choose a client"),
    receivedOn: z
      .string()
      .trim()
      .refine((v) => DATE_RE.test(v) && !Number.isNaN(Date.parse(v)), "Enter the date the payment was received"),
    amount: positiveMoney("Enter an amount above 0 (up to 2 decimals)"),
    currency: z.enum(CURRENCIES, { message: "Choose GHS or USD" }),
    exchangeRate: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .refine((v) => v === null || (/^\d+(\.\d{1,6})?$/.test(v) && Number(v) > 0 && Number(v) < 1_000_000), "Enter a rate above 0 (up to 6 decimals)"),
    method: z.enum(PAYMENT_METHODS, { message: "Choose how the payment was made" }),
    depositAccountId: requiredUuid("Choose the account the money went into"),
    reference: optionalText(100, "Keep the reference under 100 characters"),
    notes: optionalText(1000, "Keep the description under 1,000 characters"),
    submissionId: z.string().regex(UUID_RE, "Reload the form and try again"),
    allocations: allocationsSchema,
  })
  // Mirrors the database rule so the user sees it on the form; the database still enforces it.
  .refine((v) => toMinor(addMoney("0.00", ...v.allocations.map((a) => a.amount))) <= toMinor(v.amount), {
    path: ["allocations"],
    message: "The amounts applied to invoices add up to more than the payment",
  });
export type PaymentInput = z.infer<typeof paymentSchema>;
export const PAYMENT_FIELDS = ["clientId", "receivedOn", "amount", "currency", "exchangeRate", "method", "depositAccountId", "reference", "notes", "submissionId"] as const;

export const reversePaymentSchema = z.object({
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(500, "Keep the reason under 500 characters"),
});

export function parseAllocationsJson(raw: string): unknown {
  if (!raw) return [];
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Shape the RPCs expect (decimal strings are sent as JSON numbers with 2 dp). */
export const toRpcAllocations = (list: AllocationInput[]) => list.map((a) => ({ invoice_id: a.invoiceId, amount: Number(a.amount) }));

// ---------------------------------------------------------------------------
// List filters
// ---------------------------------------------------------------------------
export const PAYMENTS_PAGE_SIZE = 25;
export const PAYMENT_SORT_KEYS = ["received_on", "receipt_number", "amount", "created_at"] as const;
export type PaymentSortKey = (typeof PAYMENT_SORT_KEYS)[number];

export interface PaymentListParams {
  q: string;
  clientId: string;
  method: PaymentMethod | "";
  status: PaymentStatus | "";
  from: string;
  to: string;
  sort: PaymentSortKey;
  dir: "asc" | "desc";
  page: number;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const validDate = (v: string) => (DATE_RE.test(v) && !Number.isNaN(Date.parse(v)) ? v : "");

export function parsePaymentListParams(sp: Record<string, string | string[] | undefined>): PaymentListParams {
  const method = first(sp.method);
  const status = first(sp.status);
  const clientId = first(sp.client);
  const sort = first(sp.sort);
  const page = Number.parseInt(first(sp.page), 10);
  let from = validDate(first(sp.from));
  let to = validDate(first(sp.to));
  if (from && to && from > to) [from, to] = [to, from];
  return {
    q: sanitizeSearch(first(sp.q)),
    clientId: UUID_RE.test(clientId) ? clientId : "",
    method: (PAYMENT_METHODS as readonly string[]).includes(method) ? (method as PaymentMethod) : "",
    status: (PAYMENT_STATUSES as readonly string[]).includes(status) ? (status as PaymentStatus) : "",
    from,
    to,
    sort: (PAYMENT_SORT_KEYS as readonly string[]).includes(sort) ? (sort as PaymentSortKey) : "received_on",
    dir: first(sp.dir) === "asc" ? "asc" : "desc",
    page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

export function paymentListHref(p: Partial<PaymentListParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.clientId) sp.set("client", p.clientId);
  if (p.method) sp.set("method", p.method);
  if (p.status) sp.set("status", p.status);
  if (p.from) sp.set("from", p.from);
  if (p.to) sp.set("to", p.to);
  if (p.sort && p.sort !== "received_on") sp.set("sort", p.sort);
  if (p.dir === "asc") sp.set("dir", "asc");
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const s = sp.toString();
  return s ? `/payments?${s}` : "/payments";
}

