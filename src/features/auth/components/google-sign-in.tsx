"use client";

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
        <SubmitButton variant="outline" className="h-10 w-full" pendingLabel="Opening Google…">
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
