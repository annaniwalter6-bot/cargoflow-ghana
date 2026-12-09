import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock, ShieldOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { logoutAction } from "@/features/auth/actions";
import { getAuthContext } from "@/lib/auth/context";

export const metadata: Metadata = { title: "No access" };

function Shell({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div className="flex size-11 items-center justify-center rounded-lg bg-warning-soft text-warning">{icon}</div>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children}
      </div>
      <form action={logoutAction}>
        <Button type="submit" variant="outline" className="h-9">
          Sign out
        </Button>
      </form>
    </div>
  );
}

export default async function NoAccessPage() {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login");
  if (ctx.status === "staff") redirect("/dashboard");
  if (ctx.status === "client") redirect("/portal");

  const ws = ctx.workspace;
  const text = "text-sm leading-relaxed text-muted-foreground";

  if (ctx.profile?.isActive && ws?.companyStatus === "pending") {
    return (
      <Shell icon={<Clock className="size-5" aria-hidden="true" />} title="Awaiting approval">
        <p className={text}>
          Thanks for signing up <strong className="text-foreground">{ws.companyName}</strong>. We review every new company before
          its workspace opens, usually within one working day. Sign in again after approval to start adding your staff and clients.
        </p>
      </Shell>
    );
  }
  if (ctx.profile?.isActive && ws?.companyStatus === "suspended") {
    return (
      <Shell icon={<ShieldOff className="size-5" aria-hidden="true" />} title="Workspace suspended">
        <p className={text}>
          The CargoFlow workspace for <strong className="text-foreground">{ws.companyName}</strong> is suspended
          {ws.reason ? ` (${ws.reason})` : ""}. Please contact CargoFlow support.
        </p>
      </Shell>
    );
  }
  if (ctx.profile?.isActive && !ws) {
    return (
      <Shell icon={<ShieldOff className="size-5" aria-hidden="true" />} title="Finish setting up">
        <p className={text}>Your account is not linked to a company yet.</p>
        <ul className={`${text} list-disc space-y-1 pl-5`}>
          <li>Starting your own freight company workspace? Set it up now.</li>
          <li>Joining a company or a client portal? Open the invitation link you were sent.</li>
        </ul>
        <Button asChild className="mt-3 h-9">
          <Link href="/onboarding">Set up my company</Link>
        </Button>
      </Shell>
    );
  }

  return (
    <Shell icon={<ShieldOff className="size-5" aria-hidden="true" />} title="No access">
      <p className={text}>
        Your account is signed in but is not linked to an active company workspace, or it has been deactivated. Please contact
        your company administrator.
      </p>
    </Shell>
  );
}
