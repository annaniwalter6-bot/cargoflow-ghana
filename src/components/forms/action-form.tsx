"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

import { FormMessage } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * Form that calls a server action with onSubmit + startTransition (React 19
 * would otherwise reset an edit form to its first-render values after an
 * action). `resetOnSuccess` clears a form used for repeated entries.
 */
export function ActionForm({
  action,
  submitLabel,
  pendingLabel = "Saving…",
  children,
  onDone,
  resetOnSuccess = false,
  className,
  submitClassName,
  variant = "outline",
  ariaLabel,
}: {
  action: (fd: FormData) => Promise<ActionState>;
  submitLabel: string;
  pendingLabel?: string;
  children: (err: Record<string, string>, values: Record<string, string>) => ReactNode;
  onDone?: () => void;
  resetOnSuccess?: boolean;
  className?: string;
  submitClassName?: string;
  variant?: "default" | "outline";
  ariaLabel?: string;
}) {
  const [state, setState] = useState<ActionState>(idleState);
  const [pending, startTransition] = useTransition();
  const [round, setRound] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={formRef}
      key={round}
      aria-label={ariaLabel}
      className={cn("space-y-3", className)}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await action(fd);
          setState(result);
          if (result.status === "success") {
            if (resetOnSuccess) setRound((r) => r + 1);
            onDone?.();
          }
        });
      }}
    >
      <FormMessage state={state} />
      {children(state.fieldErrors ?? {}, state.status === "error" ? (state.values ?? {}) : {})}
      <Button type="submit" variant={variant} className={cn("h-9", submitClassName)} disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {pending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
