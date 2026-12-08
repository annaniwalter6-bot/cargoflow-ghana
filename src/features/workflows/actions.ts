"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getAuthContext } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { errorState, formString, successState, zodFieldErrors, type ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

const templateSchema = z.object({
  name: z.string().trim().min(2, "Name the milestone").max(120, "Too long"),
  description: z.string().trim().max(300, "Too long").transform((v) => (v === "" ? null : v)),
  sortOrder: z
    .string()
    .trim()
    .regex(/^\d{1,5}$/, "Enter a number")
    .transform(Number)
    .refine((n) => n <= 10000, "Too large"),
  isRequired: z.boolean(),
  isActive: z.boolean(),
});

async function manager() {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "workflows.manage")) return null;
  return ctx;
}

function parse(formData: FormData) {
  return templateSchema.safeParse({
    name: formString(formData, "name"),
    description: formString(formData, "description"),
    sortOrder: formString(formData, "sortOrder"),
    isRequired: formString(formData, "isRequired") === "on",
    isActive: formData.getAll("isActive").includes("on"),
  });
}

/** Changes apply to shipments booked afterwards; existing shipments keep their milestones. */
export async function saveTemplateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await manager();
  if (!ctx) return errorState("Only managers can customise milestone workflows.");
  const templateId = formString(formData, "templateId");
  const direction = formString(formData, "direction");
  const parsed = parse(formData);
  if (!parsed.success) return errorState("Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const v = parsed.data;
  const row = { name: v.name, description: v.description, sort_order: v.sortOrder, is_required: v.isRequired, is_active: v.isActive };

  const db = await createClient();
  const { error } = templateId
    ? await db.from("milestone_templates").update(row).eq("id", templateId).eq("company_id", ctx.company.id)
    : direction === "import" || direction === "export"
      ? await db.from("milestone_templates").insert({ ...row, company_id: ctx.company.id, direction })
      : { error: { code: "22023" } };
  if (error) {
    return errorState(error.code === "23505" ? "A milestone with this name already exists for this direction." : "The milestone could not be saved.");
  }
  revalidatePath("/admin/workflows");
  return successState(templateId ? "Milestone saved." : "Milestone added.");
}
