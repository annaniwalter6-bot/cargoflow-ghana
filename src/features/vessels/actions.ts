"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, formValues, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

import type { Json } from "@/types/database";

import { mapScheduleCsv } from "./csv";
import { scheduleSchema } from "./schemas";

const FIELDS = ["vesselName", "imoNumber", "shippingLineId", "voyageNumber", "port", "terminal", "eta", "etd", "ata", "atd", "manifestReference", "notes"] as const;

async function managerContext() {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "vessels.manage")) return null;
  return ctx;
}

export async function saveScheduleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await managerContext();
  if (!ctx) return errorState("You do not have permission to manage vessel schedules.");
  const scheduleId = formString(formData, "scheduleId");
  const values = formValues(formData, FIELDS);
  const parsed = scheduleSchema.safeParse({ ...values, verified: formString(formData, "verified") === "on" });
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error), values);
  const v = parsed.data;
  const row = {
    vessel_name: v.vesselName,
    imo_number: v.imoNumber,
    shipping_line_id: v.shippingLineId,
    voyage_number: v.voyageNumber,
    port: v.port,
    terminal: v.terminal,
    eta: v.eta,
    etd: v.etd,
    ata: v.ata,
    atd: v.atd,
    manifest_reference: v.manifestReference,
    notes: v.notes,
    source: "manual" as const,
    ...(v.verified ? { last_verified_at: new Date().toISOString() } : {}),
  };

  const db = await createClient();
  const result = scheduleId
    ? await db.from("vessel_schedules").update(row).eq("id", scheduleId).select("id").single()
    : await db.from("vessel_schedules").insert({ ...row, company_id: ctx.company.id }).select("id").single();
  if (result.error) {
    const msg =
      result.error.code === "23505"
        ? "A schedule for this vessel, voyage and port already exists."
        : result.error.code === "42501"
          ? "You do not have permission to manage vessel schedules."
          : "The schedule could not be saved.";
    return errorState(msg, undefined, values);
  }
  revalidatePath("/vessels");
  redirect(`/vessels/${result.data.id}?saved=1`);
}

export interface ImportResult extends ActionState {
  inserted?: number;
  updated?: number;
  rowErrors?: { line: number; message: string }[];
}

export async function importSchedulesAction(_prev: ImportResult, formData: FormData): Promise<ImportResult> {
  const ctx = await managerContext();
  if (!ctx) return errorState("You do not have permission to import vessel schedules.");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return errorState("Choose a CSV file to import.");
  if (file.size > 2 * 1024 * 1024) return errorState("The file is larger than 2 MB.");
  if (/\.xlsx?$/i.test(file.name)) {
    return errorState("Excel files are not supported yet. In Excel use File → Save As → CSV, then upload the CSV.");
  }

  const { rows, errors, unknownHeaders } = mapScheduleCsv(await file.text());
  if (errors.length > 0) {
    // All-or-nothing: nothing is saved when any row is invalid.
    return { status: "error", message: `${errors.length} row(s) need fixing. Nothing was imported.`, rowErrors: errors.slice(0, 50) };
  }
  if (rows.length === 0) return errorState("The file has no schedule rows.");

  const db = await createClient();
  const { data, error } = await db.rpc("import_vessel_schedules", { p_company_id: ctx.company.id, p_rows: rows as unknown as Json });
  if (error) {
    return errorState(error.code === "42501" ? "You do not have permission to import schedules." : "The import failed; nothing was saved. Check the values and try again.");
  }
  const counts = data?.[0] ?? { inserted: 0, updated: 0 };
  revalidatePath("/vessels");
  return {
    ...successState(
      `Imported ${counts.inserted} new and updated ${counts.updated} existing schedule(s).` +
        (unknownHeaders.length ? ` Ignored columns: ${unknownHeaders.join(", ")}.` : ""),
    ),
    inserted: counts.inserted,
    updated: counts.updated,
  };
}
