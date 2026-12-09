import type { Metadata } from "next";
import Link from "next/link";
import { MailOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AcceptInvitationForm } from "@/features/accounts/components/account-forms";
import { INVITATION_STATE_MESSAGES, isInvitationToken } from "@/features/accounts/schemas";
import { logoutAction } from "@/features/auth/actions";
import { getAuthContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invitation", referrer: "no-referrer" };

type Props = { params: Promise<{ token: string }> };

function Invalid({ message }: { message: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Invitation</h1>
      <p role="alert" className="text-sm text-muted-foreground">
        {message}
      </p>
      <Button asChild variant="outline" className="h-9">
        <Link href="/login">Go to sign in</Link>
      </Button>
    </div>
  );
}

export default async function InvitationPage({ params }: Props) {
  const { token } = await params;
  if (!isInvitationToken(token)) return <Invalid message="This invitation link is not valid." />;

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invitation", { p_token: token });
  const inv = data?.[0];
  if (!inv) return <Invalid message="This invitation link is not valid." />;
  if (inv.state !== "valid") return <Invalid message={INVITATION_STATE_MESSAGES[inv.state] ?? "This invitation cannot be used."} />;

  const ctx = await getAuthContext();
  const here = `/invite/${token}`;
  const what =
    inv.kind === "client"
      ? `the client portal of ${inv.company_name} for ${inv.client_name}`
      : `${inv.company_name} as ${inv.role_name}`;

  return (
    <div className="space-y-6">
      <div className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <MailOpen className="size-5" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">You are invited</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Join <strong className="text-foreground">{what}</strong> on CargoFlow. The invitation is for{" "}
          <strong className="text-foreground">{inv.email}</strong>.
        </p>
      </div>

      {ctx.status === "anonymous" ? (
        <div className="space-y-3">
          <Button asChild className="h-9 w-full">
            <Link href={`/signup?next=${encodeURIComponent(here)}&email=${encodeURIComponent(inv.email)}`}>Create my account</Link>
          </Button>
          <Button asChild variant="outline" className="h-9 w-full">
            <Link href={`/login?next=${encodeURIComponent(here)}`}>I already have an account</Link>
          </Button>
        </div>
      ) : ctx.status === "no_access" && !ctx.workspace ? (
        <AcceptInvitationForm token={token} label="Accept invitation" />
      ) : (
        <div className="space-y-3">
          <p role="alert" className="rounded-md border border-warning/20 bg-warning-soft px-3 py-2 text-sm text-warning">
            You are signed in as {ctx.status === "no_access" ? (ctx.profile?.email ?? "another user") : ctx.profile.email}, which already
            belongs to a company. Sign out, then open this link again to use {inv.email}.
          </p>
          <form action={logoutAction}>
            <Button type="submit" variant="outline" className="h-9">
              Sign out
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
