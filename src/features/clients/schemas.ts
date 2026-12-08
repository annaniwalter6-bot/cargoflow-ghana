import { z } from "zod";

export const CLIENT_TYPES = ["importer", "exporter", "both"] as const;
export const CLIENT_STATUSES = ["active", "inactive"] as const;

export type ClientType = (typeof CLIENT_TYPES)[number];

export const CLIENT_KINDS = ["company", "individual"] as const;
export type ClientKind = (typeof CLIENT_KINDS)[number];
export const CLIENT_KIND_LABELS: Record<ClientKind, string> = { company: "Company", individual: "Individual" };
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  importer: "Importer",
  exporter: "Exporter",
  both: "Importer & exporter",
};

/** Empty strings become null so optional columns are stored as NULL. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((v) => (v === "" ? null : v));

/**
 * Mirrors the `public.clients` CHECK constraints. `company_id` and
 * `created_by` are NEVER accepted from the form: the server action derives
 * them from the signed-in user's auth context.
 */
export const createClientSchema = z.object({
  clientCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(30, "Use at most 30 characters")
    .refine((v) => v === "" || /^[A-Z0-9][A-Z0-9_-]*$/.test(v), "Use letters, numbers, hyphens or underscores")
    .transform((v) => (v === "" ? null : v)),
  name: z.string().trim().min(2, "Enter the client's name").max(200, "Name is too long"),
  clientType: z.enum(CLIENT_TYPES, { message: "Choose a client type" }),
  clientKind: z.enum(CLIENT_KINDS, { message: "Choose company or individual" }).default("company"),
  tin: optionalText(40, "TIN is too long"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email is too long")
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address")
    .transform((v) => (v === "" ? null : v)),
  phone: z
    .string()
    .trim()
    .max(40, "Phone number is too long")
    .refine((v) => v === "" || /^\+?[\d\s()-]{6,}$/.test(v), "Enter a valid phone number")
    .transform((v) => (v === "" ? null : v)),
  address: optionalText(500, "Address is too long"),
  notes: optionalText(2000, "Notes are too long"),
});

export type CreateClientInput = z.infer<typeof createClientSchema>;

// ---------------------------------------------------------------------------
// List view: URL search params → validated query options
// ---------------------------------------------------------------------------

export const CLIENT_SORT_KEYS = ["name", "client_code", "created_at"] as const;
export type ClientSortKey = (typeof CLIENT_SORT_KEYS)[number];

export const CLIENTS_PAGE_SIZE = 25;

export interface ClientListParams {
  q: string;
  status: ClientStatus | "";
  sort: ClientSortKey;
  direction: "asc" | "desc";
  page: number;
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/**
 * Removes characters with meaning in PostgREST filter syntax (`,` `(` `)` `"`
 * `\`) and in LIKE patterns (`%` `_` `*`) so user input can only ever be a
 * literal substring search.
 */
export function sanitizeSearchTerm(raw: string): string {
  return raw
    .replace(/[,()"\\%_*:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export function parseClientListParams(searchParams: Record<string, string | string[] | undefined>): ClientListParams {
  const status = first(searchParams.status);
  const sort = first(searchParams.sort);
  const direction = first(searchParams.dir);
  const page = Number.parseInt(first(searchParams.page), 10);
  return {
    q: sanitizeSearchTerm(first(searchParams.q)),
    status: (CLIENT_STATUSES as readonly string[]).includes(status) ? (status as ClientStatus) : "",
    sort: (CLIENT_SORT_KEYS as readonly string[]).includes(sort) ? (sort as ClientSortKey) : "name",
    direction: direction === "desc" ? "desc" : "asc",
    page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

/** Serialises list params back to a query string, omitting defaults. */
export function clientListHref(params: Partial<ClientListParams>, base = "/clients"): string {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status) sp.set("status", params.status);
  if (params.sort && params.sort !== "name") sp.set("sort", params.sort);
  if (params.direction === "desc") sp.set("dir", "desc");
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

export const contactSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the contact's name").max(150, "Too long"),
  jobTitle: optionalText(100, "Too long"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email is too long")
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address")
    .transform((v) => (v === "" ? null : v)),
  phone: z
    .string()
    .trim()
    .max(40, "Phone number is too long")
    .refine((v) => v === "" || /^\+?[\d\s()-]{6,}$/.test(v), "Enter a valid phone number")
    .transform((v) => (v === "" ? null : v)),
  isPrimary: z.boolean(),
});

/** Credit terms are FINANCIAL data (finance roles only). Amounts stay decimal strings. */
export const creditTermsSchema = z.object({
  paymentTermsDays: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, "Enter the number of days (0–365)")
    .transform(Number)
    .refine((n) => n <= 365, "Enter the number of days (0–365)"),
  creditLimit: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{1,16}(\.\d{1,2})?$/.test(v.replace(/,/g, "")), "Enter an amount, e.g. 50000.00")
    .transform((v) => (v === "" ? null : v.replace(/,/g, ""))),
  currency: z.enum(["GHS", "USD"], { message: "Choose GHS or USD" }),
  notes: optionalText(500, "Too long"),
});
