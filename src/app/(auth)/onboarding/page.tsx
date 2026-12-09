import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CompanyForm } from "@/features/accounts/components/account-forms";
import { logoutAction } from "@/features/auth/actions";
import { getAuthContext } from "@/lib/auth/context";

export const metadata: Metadata = { title: "Set up your company" };

export default async function OnboardingPage() {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login?next=%2Fonboarding");
  if (ctx.status === "staff") redirect("/dashboard");
  if (ctx.status === "client") redirect("/portal");
  // Already submitted a company, or the account is deactivated.
  if (ctx.workspace || !ctx.profile?.isActive) redirect("/no-access");

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Step 2 of 2</p>
        <h1 className="text-2xl font-semibold tracking-tight">Set up your company</h1>
        <p className="text-sm text-muted-foreground">
          You will be the company administrator. Once approved, you can add your staff and clients.
        </p>
      </div>
      <CompanyForm />
      <p className="text-xs leading-relaxed text-muted-foreground">
        Joining an existing company instead? Ask its administrator for an invitation link.
      </p>
      <form action={logoutAction}>
        <button type="submit" className="text-sm font-medium text-primary hover:underline">
          Sign out
        </button>
      </form>
    </div>
  );
}
