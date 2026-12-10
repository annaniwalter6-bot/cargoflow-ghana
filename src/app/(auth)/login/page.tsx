import type { Metadata } from "next";
import Link from "next/link";

import { LoginForm } from "@/features/auth/components/auth-forms";
import { GoogleSignIn } from "@/features/auth/components/google-sign-in";
import { LOGIN_ERRORS, isGoogleSignInEnabled } from "@/lib/auth/oauth";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ next?: string; error?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { next, error } = await searchParams;
  const errorMessage = typeof error === "string" ? LOGIN_ERRORS[error] : undefined;
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm text-muted-foreground">Sign in to your company workspace or client portal.</p>
      </div>
      {isGoogleSignInEnabled() && <GoogleSignIn next={typeof next === "string" ? next : undefined} />}
      <LoginForm next={next} errorMessage={errorMessage} />
      <p className="border-t pt-5 text-center text-sm text-muted-foreground">
        New freight forwarder?{" "}
        <Link href="/signup" className="font-medium text-primary hover:underline">
          Create a company account
        </Link>
      </p>
    </div>
  );
}
