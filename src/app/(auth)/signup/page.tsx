import type { Metadata } from "next";

import { SignupForm } from "@/features/accounts/components/account-forms";
import { sanitizeNext } from "@/lib/auth/routes";

export const metadata: Metadata = { title: "Create your account" };

type Props = { searchParams: Promise<{ next?: string; email?: string }> };

export default async function SignupPage({ searchParams }: Props) {
  const { next, email } = await searchParams;
  const safeNext = next ? sanitizeNext(next, "") : "";
  const invited = safeNext.startsWith("/invite/");
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{invited ? "Create your account" : "Start with CargoFlow"}</h1>
        <p className="text-sm text-muted-foreground">
          {invited
            ? "Create your account with the email address the invitation was sent to."
            : "Create your account, then tell us about your company. We review every new company before its workspace opens."}
        </p>
      </div>
      <SignupForm next={safeNext || undefined} email={typeof email === "string" ? email.slice(0, 254) : undefined} />
    </div>
  );
}
