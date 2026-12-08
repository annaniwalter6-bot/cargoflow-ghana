"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import { contactSchema, createClientSchema, creditTermsSchema } from "./schemas";

/** PostgreSQL SQLSTATE codes surfaced by PostgREST. */
const UNIQUE_VIOLATION = "23505";
const INSUFFICIENT_PRIVILEGE = "42501";

const FIELDS = ["clientCode", "name", "clientType", "clientKind", "tin", "email", "phone", "address", "notes"] as const;

export async function createClientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // Server-side authorization (the UI hiding the button is not a control).
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "clients.create")) {
    return errorState("You do not have permission to create clients.");
  }

  const values = formValues(formData, FIELDS);
  const parsed = createClientSchema.safeParse(values);
  if (!parsed.success) {
    return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  }
  const input = parsed.data;

  const supabase = await createClient();
  // company_id / created_by come from the verified auth context, never the form.
  // RLS (`clients.create` on that company) re-checks this in the database, and
  // the audit trigger records the insert.
  const { error } = await supabase
    .from("clients")
    .insert({
      company_id: ctx.company.id,
      created_by: ctx.userId,
      client_code: input.clientCode,
      name: input.name,
      client_type: input.clientType,
      client_kind: input.clientKind,
      tin: input.tin,
      email: input.email,
      phone: input.phone,
      address: input.address,
      notes: input.notes,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      return errorState(
        "Please correct the highlighted fields.",
        { clientCode: "This client code is already used by another client" },
        values,
      );
    }
    if (error.code === INSUFFICIENT_PRIVILEGE) {
      return errorState("You do not have permission to create clients.");
    }
    console.error("create client failed:", error.code);
    return errorState("The client could not be saved. Please try again.", undefined, values);
  }

  revalidatePath("/clients");
  redirect("/clients?created=1");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function staffWith(permission: Parameters<typeof hasPermission>[1]) {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, permission)) return null;
  return ctx;
}

export async function updateClientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffWith("clients.update");
  if (!ctx) return errorState("You do not have permission to edit clients.");
  const clientId = formString(formData, "clientId");
  if (!UUID_RE.test(clientId)) return errorState("Missing client.");
  const values = formValues(formData, FIELDS);
  const parsed = createClientSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const input = parsed.data;
  const db = await createClient();
  const { data, error } = await db
    .from("clients")
    .update({
      client_code: input.clientCode,
      name: input.name,
      client_type: input.clientType,
      client_kind: input.clientKind,
      tin: input.tin,
      email: input.email,
      phone: input.phone,
      address: input.address,
      notes: input.notes,
    })
    .eq("id", clientId)
    .eq("company_id", ctx.company.id)
    .select("id");
  if (error?.code === UNIQUE_VIOLATION) {
    return errorState("Please correct the highlighted fields.", { clientCode: "This client code is already used by another client" }, values);
  }
  if (error || !data?.length) return errorState("The client could not be saved.", undefined, values);
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}?saved=1`);
}

export async function setClientStatusAction(formData: FormData): Promise<void> {
  const ctx = await staffWith("clients.update");
  if (!ctx) return;
  const clientId = formString(formData, "clientId");
  const status = formString(formData, "status");
  if (!UUID_RE.test(clientId) || (status !== "active" && status !== "inactive")) return;
  const db = await createClient();
  await db.from("clients").update({ status }).eq("id", clientId).eq("company_id", ctx.company.id);
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/clients");
}

export async function saveContactAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffWith("clients.update");
  if (!ctx) return errorState("You do not have permission to manage contacts.");
  const clientId = formString(formData, "clientId");
  const contactId = formString(formData, "contactId");
  const values = formValues(formData, ["fullName", "jobTitle", "email", "phone"]);
  const parsed = contactSchema.safeParse({ ...values, isPrimary: formString(formData, "isPrimary") === "on" });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;
  const db = await createClient();
  if (v.isPrimary) {
    // Only one primary contact per client (unique index); demote the current one first.
    await db.from("client_contacts").update({ is_primary: false }).eq("client_id", clientId).eq("is_primary", true);
  }
  const row = { full_name: v.fullName, job_title: v.jobTitle, email: v.email, phone: v.phone, is_primary: v.isPrimary };
  const { error } = contactId
    ? await db.from("client_contacts").update(row).eq("id", contactId).eq("client_id", clientId)
    : await db.from("client_contacts").insert({ ...row, company_id: ctx.company.id, client_id: clientId });
  if (error) return errorState("The contact could not be saved.", undefined, values);
  revalidatePath(`/clients/${clientId}`);
  return successState(contactId ? "Contact updated." : "Contact added.");
}

export async function deleteContactAction(formData: FormData): Promise<void> {
  const ctx = await staffWith("clients.update");
  if (!ctx) return;
  const clientId = formString(formData, "clientId");
  const db = await createClient();
  await db.from("client_contacts").delete().eq("id", formString(formData, "contactId")).eq("client_id", clientId);
  revalidatePath(`/clients/${clientId}`);
}

/** Financial: requires finance.manage (Super Administrator, Managing Director, Accountant). */
export async function saveCreditTermsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await staffWith("finance.manage");
  if (!ctx) return errorState("Only finance staff can set credit terms.");
  const clientId = formString(formData, "clientId");
  if (!UUID_RE.test(clientId)) return errorState("Missing client.");
  const values = formValues(formData, ["paymentTermsDays", "creditLimit", "currency", "notes"]);
  const parsed = creditTermsSchema.safeParse(values);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;
  const db = await createClient();
  // numeric(18,2) column: pass the exact decimal string, never a float.
  const terms = {
    payment_terms_days: v.paymentTermsDays,
    credit_limit: v.creditLimit as unknown as number | null,
    currency: v.currency,
    notes: v.notes,
  };
  const { data: existing } = await db.from("client_credit_terms").select("client_id").eq("client_id", clientId).maybeSingle();
  const { error } = existing
    ? await db.from("client_credit_terms").update(terms).eq("client_id", clientId)
    : await db.from("client_credit_terms").insert({ ...terms, client_id: clientId, company_id: ctx.company.id });
  if (error) return errorState("The credit terms could not be saved.", undefined, values);
  revalidatePath(`/clients/${clientId}`);
  return successState("Credit terms saved.");
}
