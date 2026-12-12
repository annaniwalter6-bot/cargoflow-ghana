"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext } from "@/lib/auth/context";
import { errorState, formString, successState, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

/** Switches the signed-in staff member's email alerts on or off. */
export async function setEmailAlertsAction(formData: FormData): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff") return errorState("Only staff accounts receive alerts.");
  const on = formString(formData, "emailAlerts") === "on";
  const db = await createClient();
  const { data, error } = await db.from("profiles").update({ email_alerts: on }).eq("id", ctx.userId).select("id");
  if (error || !data?.length) return errorState("Your alert setting could not be saved.");
  revalidatePath("/profile");
  return successState(on ? "Email alerts are on." : "Email alerts are off. You can switch them back on at any time.");
}
