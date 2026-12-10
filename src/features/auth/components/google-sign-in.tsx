"use client";

import Image from "next/image";

import { SubmitButton } from "@/components/forms/form-controls";

import { googleSignInAction } from "../actions";

/**
 * "Continue with Google" plus an "or" divider. Shown only when Google sign-in
 * is enabled for the deployment (the page decides; the action re-checks).
 */
export function GoogleSignIn({ next, intent = "login" }: { next?: string; intent?: "login" | "signup" }) {
  return (
    <div className="space-y-4">
      <form action={googleSignInAction}>
        {next && <input type="hidden" name="next" value={next} />}
        <input type="hidden" name="intent" value={intent} />
        <SubmitButton variant="outline" className="h-10 w-full gap-2.5" pendingLabel="Opening Google…">
          {/* Google's official "G" (from Google's sign-in branding assets), cropped from its button frame. */}
          <Image src="/brand/google-g.svg" alt="" width={18} height={18} unoptimized aria-hidden="true" />
          {intent === "signup" ? "Sign up with Google" : "Continue with Google"}
        </SubmitButton>
      </form>
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        or with email
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
