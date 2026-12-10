"use client";

import Image from "next/image";

import { SubmitButton } from "@/components/forms/form-controls";

import { googleSignInAction } from "../actions";

/**
 * "Sign in with Google" plus an "or" divider. Shown only when Google sign-in
 * is enabled for the deployment (the page decides; the action re-checks).
 */
export function GoogleSignIn({ next, intent = "login" }: { next?: string; intent?: "login" | "signup" }) {
  return (
    <div className="space-y-4">
      <form action={googleSignInAction}>
        {next && <input type="hidden" name="next" value={next} />}
        <input type="hidden" name="intent" value={intent} />
        {/* Google's dark pill button (colours from Google's sign-in branding kit). */}
        <SubmitButton
          variant="outline"
          className="h-10 w-full gap-2.5 rounded-full border-[#8E918F] bg-[#131314] px-3 text-sm font-medium text-[#E3E3E3] hover:bg-[#2a2a2c] hover:text-[#E3E3E3] dark:border-[#8E918F] dark:bg-[#131314] dark:hover:bg-[#2a2a2c]"
          pendingLabel="Opening Google…"
        >
          {/* Google's official "G" (from Google's sign-in branding kit), cropped from its button frame. */}
          <Image src="/brand/google-g.svg" alt="" width={20} height={20} unoptimized aria-hidden="true" />
          {intent === "signup" ? "Sign up with Google" : "Sign in with Google"}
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
