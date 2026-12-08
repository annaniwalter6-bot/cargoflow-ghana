import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

export const statusBadgeVariants = cva(
  "inline-flex h-[1.375rem] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium ring-1 ring-inset",
  {
    variants: {
      tone: {
        neutral: "bg-neutral-soft text-neutral-tone ring-neutral-tone/15",
        info: "bg-info-soft text-info ring-info/15",
        success: "bg-success-soft text-success ring-success/15",
        warning: "bg-warning-soft text-warning ring-warning/20",
        danger: "bg-danger-soft text-danger ring-danger/15",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

const dotTone: Record<NonNullable<StatusTone>, string> = {
  neutral: "bg-neutral-tone",
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

export type StatusTone = VariantProps<typeof statusBadgeVariants>["tone"];

interface StatusBadgeProps extends Omit<ComponentProps<"span">, "children"> {
  tone?: StatusTone;
  label: string;
  /** Show a leading status dot (default true). */
  dot?: boolean;
}

/** Compact, accessible status indicator for tables and detail headers. */
export function StatusBadge({ tone = "neutral", label, dot = true, className, ...props }: StatusBadgeProps) {
  const resolved = tone ?? "neutral";
  return (
    <span
      data-slot="status-badge"
      data-tone={resolved}
      className={cn(statusBadgeVariants({ tone: resolved }), className)}
      {...props}
    >
      {dot && <span aria-hidden="true" className={cn("size-1.5 rounded-full", dotTone[resolved])} />}
      {label}
    </span>
  );
}
