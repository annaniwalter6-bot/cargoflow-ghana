import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { logoutAction } from "@/features/auth/actions";
import { getAuthContext } from "@/lib/auth/context";

export const metadata: Metadata = { title: "No access" };

export default async function NoAccessPage() {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status === "staff") redirect("/dashboard");
  if (ctx.status === "client") redirect("/portal");

  return (
    <div className="space-y-6">
      <div className="flex size-11 items-center justify-center rounded-lg bg-warning-soft text-warning">
        <ShieldOff className="size-5" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">No access</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Your account is signed in but is not linked to an active company workspace, or it has been deactivated.
          Please contact your company administrator.
        </p>
      </div>
      <form action={logoutAction}>
        <Button type="submit" variant="outline" className="h-9">
          Sign out
        </Button>
      </form>
    </div>
  );
}
