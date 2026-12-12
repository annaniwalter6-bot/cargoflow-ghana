"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext, type StaffContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { expenseSchema, reverseExpenseSchema } from "./schemas";

type DbError = { code?: string; message?: string } | null;

function dbMessage(error: DbError, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "42501") return "You do not have permission to do that.";
  if (error.code === "23514" || error.code === "23000") {
    const msg = error.message ?? "";
    if (msg && !/violates check constraint|_check"?$/.test(msg)) return msg;
    return "Some values are not allowed. Please check the form.";
  }
  if (error.code === "23503") return "The category, supplier, account or shipment was not found.";
  return fallback;
}

async function financeOrError(): Promise<StaffContext | ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "finance.manage")) {
    return errorState("Only finance staff can record expenses.");
  }
  return ctx;
}
const isState = (v: StaffContext | ActionState): v is ActionState => v.status !== "staff";

const KEYS = [
  "shipmentId", "categoryId", "description", "amount", "currency", "exchangeRate", "incurredOn", "paymentMode",
  "paidFromAccountId", "supplierId", "newSupplierName", "isDisbursement", "reference",
] as const;

function refresh(shipmentId: string | null, supplierId?: string | null) {
  revalidatePath("/finance");
  revalidatePath("/suppliers");
  revalidatePath(supplierId ? `/suppliers/${supplierId}` : "/suppliers/[id]", supplierId ? undefined : "page");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/finance");
  revalidatePath("/reports");
  if (shipmentId) revalidatePath(`/shipments/${shipmentId}`);
}

export async function createExpenseAction(formData: FormData): Promise<ActionState> {
  const ctx = await financeOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, KEYS);
  const parsed = expenseSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const v = parsed.data;
  const db = await createClient();

  // A disbursement is recoverable from the shipment's client.
  let clientId: string | null = null;
  if (v.shipmentId) {
    const { data: ship } = await db.from("shipments").select("id, client_id").eq("id", v.shipmentId).eq("company_id", ctx.company.id).maybeSingle();
    if (!ship) return errorState("Shipment not found.", { shipmentId: "Shipment not found" }, raw);
    if (v.isDisbursement) clientId = ship.client_id;
  }

  let supplierId = v.supplierId;
  if (!supplierId && v.newSupplierName) {
    const { data: existing } = await db.from("suppliers").select("id").eq("company_id", ctx.company.id).ilike("name", v.newSupplierName.replace(/[%_\\]/g, "\\$&")).maybeSingle();
    if (existing) {
      supplierId = existing.id;
    } else {
      const { data: created, error: supErr } = await db
        .from("suppliers")
        .insert({ company_id: ctx.company.id, name: v.newSupplierName })
        .select("id")
        .single();
      if (supErr || !created) return errorState(dbMessage(supErr, "The supplier could not be added."), undefined, raw);
      supplierId = created.id;
    }
  }

  const { data, error } = await db
    .from("expenses")
    .insert({
      company_id: ctx.company.id,
      category_id: v.categoryId,
      supplier_id: supplierId,
      shipment_id: v.shipmentId,
      client_id: clientId,
      is_disbursement: v.isDisbursement,
      description: v.description,
      amount: Number(v.amount),
      currency: v.currency,
      exchange_rate: v.currency === "GHS" ? null : v.exchangeRate === null ? null : Number(v.exchangeRate),
      incurred_on: v.incurredOn,
      paid_from_account_id: v.paymentMode === "paid" ? v.paidFromAccountId : null,
      reference: v.reference,
    })
    .select("id, expense_number")
    .single();
  if (error || !data) return errorState(dbMessage(error, "The expense could not be recorded."), undefined, raw);
  refresh(v.shipmentId, supplierId);
  return successState(
    v.paymentMode === "owed"
      ? `Bill ${data.expense_number} recorded: owed to the supplier and posted to the ledger.`
      : `Expense ${data.expense_number} recorded and posted to the ledger.`,
  );
}

export async function reverseExpenseAction(formData: FormData): Promise<ActionState> {
  const ctx = await financeOrError();
  if (isState(ctx)) return ctx;
  const raw = formValues(formData, ["expenseId", "shipmentId", "reason"]);
  const parsed = reverseExpenseSchema.safeParse(raw);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), raw);
  const db = await createClient();
  const { error } = await db.rpc("reverse_expense", { p_expense_id: parsed.data.expenseId, p_reason: parsed.data.reason });
  if (error) return errorState(dbMessage(error, "The expense could not be reversed."), undefined, raw);
  refresh(parsed.data.shipmentId);
  return successState("Expense reversed. A correcting journal entry was posted.");
}
