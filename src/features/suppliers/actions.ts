"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { reverseSupplierPaymentSchema, supplierPaymentSchema, supplierSchema } from "./schemas";

type DbError = { code?: string; message?: string } | null;

function dbMessage(error: DbError, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "42501") return "You do not have permission to do that.";
  if (error.code === "23514" || error.code === "23000" || error.code === "22023" || error.code === "P0002") {
    const msg = error.message ?? "";
    if (msg && !/violates check constraint|_check"?$/.test(msg)) return msg;
    return "Some values are not allowed. Please check the form.";
  }
  if (error.code === "23503") return "The supplier or account was not found.";
  return fallback;
}

async function financeOrError(): Promise<StaffContext | ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "finance.manage")) {
    return errorState("Only finance staff can manage suppliers and supplier payments.");
  }
  return ctx;
}
const isState = (v: StaffContext | ActionState): v is ActionState => v.status !== "staff";

function refresh(supplierId?: string) {
  revalidatePath("/suppliers");
  if (supplierId) revalidatePath(`/suppliers/${supplierId}`);
  revalidatePath("/finance");
  revalidatePath("/dashboard/finance");
}

const SUPPLIER_KEYS = ["name", "supplierType", "phone", "email", "tin", "address", "paymentTermsDays", "notes"] as const;

export async function saveSupplierAction(formData: FormData): Promise<ActionState> {
  const ctx = await financeOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, SUPPLIER_KEYS);
  const parsed = supplierSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const v = parsed.data;
  const row = {
    name: v.name,
    supplier_type: v.supplierType,
    phone: v.phone,
    email: v.email,
    tin: v.tin,
    address: v.address,
    payment_terms_days: v.paymentTermsDays,
    notes: v.notes,
  };
  const db = await createClient();
  const supplierId = formString(formData, "supplierId");
  if (supplierId) {
    const { data, error } = await db.from("suppliers").update(row).eq("id", supplierId).eq("company_id", ctx.company.id).select("id");
    if (error?.code === "23505") return errorState("Another supplier already has this name.", { name: "Name already used" }, raw);
    if (error) return errorState(dbMessage(error, "The supplier could not be saved."), undefined, raw);
    if (!data?.length) return errorState("Supplier not found.", undefined, raw);
    refresh(supplierId);
    return successState("Supplier details saved.");
  }
  const { data, error } = await db.from("suppliers").insert({ ...row, company_id: ctx.company.id }).select("id").single();
  if (error?.code === "23505") return errorState("A supplier with this name already exists.", { name: "Name already used" }, raw);
  if (error || !data) return errorState(dbMessage(error, "The supplier could not be added."), undefined, raw);
  refresh(data.id);
  return successState(`${v.name} added.`);
}

/** Active / inactive (inactive suppliers are hidden from the expense form). */
export async function setSupplierActiveAction(formData: FormData): Promise<ActionState> {
  const ctx = await financeOrError();
  if (isState(ctx)) return ctx;
  const supplierId = formString(formData, "supplierId");
  const active = formString(formData, "active") === "true";
  const db = await createClient();
  const { data, error } = await db.from("suppliers").update({ is_active: active }).eq("id", supplierId).eq("company_id", ctx.company.id).select("id");
  if (error) return errorState(dbMessage(error, "The supplier could not be updated."));
  if (!data?.length) return errorState("Supplier not found.");
  refresh(supplierId);
  return successState(active ? "Supplier reactivated." : "Supplier made inactive.");
}

const PAYMENT_KEYS = ["supplierId", "submissionId", "paidOn", "amount", "currency", "exchangeRate", "method", "paidFromAccountId", "reference", "notes"] as const;

export async function recordSupplierPaymentAction(formData: FormData): Promise<ActionState> {
  const ctx = await financeOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, PAYMENT_KEYS);
  const parsed = supplierPaymentSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const v = parsed.data;
  const db = await createClient();
  const { data, error } = await db
    .from("supplier_payments")
    .insert({
      company_id: ctx.company.id,
      supplier_id: v.supplierId,
      submission_id: v.submissionId,
      paid_on: v.paidOn,
      amount: Number(v.amount),
      currency: v.currency,
      exchange_rate: v.currency === "GHS" ? null : v.exchangeRate === null ? null : Number(v.exchangeRate),
      method: v.method,
      paid_from_account_id: v.paidFromAccountId,
      reference: v.reference,
      notes: v.notes,
    })
    .select("payment_number")
    .single();
  if (error?.code === "23505") {
    refresh(v.supplierId);
    return successState("This payment was already recorded.");
  }
  if (error || !data) return errorState(dbMessage(error, "The payment could not be recorded."), undefined, raw);
  refresh(v.supplierId);
  return successState(`Payment ${data.payment_number} recorded and posted to the ledger.`);
}

export async function reverseSupplierPaymentAction(formData: FormData): Promise<ActionState> {
  const ctx = await financeOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, ["paymentId", "supplierId", "reason"]);
  const parsed = reverseSupplierPaymentSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const db = await createClient();
  const { error } = await db.rpc("reverse_supplier_payment", { p_payment_id: parsed.data.paymentId, p_reason: parsed.data.reason });
  if (error) return errorState(dbMessage(error, "The payment could not be reversed."), undefined, raw);
  refresh(parsed.data.supplierId);
  return successState("Payment reversed. A correcting journal entry was posted.");
}
