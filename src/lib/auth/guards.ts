import "server-only";

import { redirect } from "next/navigation";

import type { Permission } from "@/lib/auth/permissions";
import { hasAnyPermission } from "@/lib/auth/permissions";

import { getAuthContext, type ClientContext, type StaffContext } from "./context";

/** Requires a signed-in client portal user; staff are sent to the staff app. */
export async function requireClient(): Promise<ClientContext> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status === "staff") redirect("/dashboard");
  if (ctx.status === "no_access") redirect("/no-access");
  return ctx;
}

/** Requires a signed-in staff member; redirects everyone else appropriately. */
export async function requireStaff(): Promise<StaffContext> {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status === "client") redirect("/portal");
  if (ctx.status === "no_access") redirect("/no-access");
  return ctx;
}

export type GuardResult =
  | { allowed: true; ctx: StaffContext }
  | { allowed: false; ctx: StaffContext };

/** Page-level permission check (any-of). The caller renders AccessDenied when not allowed. */
export async function checkPermission(...anyOf: Permission[]): Promise<GuardResult> {
  const ctx = await requireStaff();
  return { allowed: hasAnyPermission(ctx.permissions, anyOf), ctx };
}
