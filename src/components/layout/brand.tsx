import { cn } from "@/lib/utils";

/** CargoFlow mark: two stacked container blocks moving forward. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="32" height="32" rx="7" fill="#1f5bd8" />
      <rect x="7" y="9" width="13" height="6" rx="1.5" fill="#ffffff" />
      <rect x="12" y="17" width="13" height="6" rx="1.5" fill="#ffffff" fillOpacity="0.62" />
      <path d="M22 12h3" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M7 20h3" stroke="#ffffff" strokeOpacity="0.62" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col leading-none", className)}>
      <span className="truncate text-[0.9375rem] font-semibold tracking-tight text-white">
        CargoFlow
      </span>
      <span className="mt-1 truncate text-[0.625rem] font-medium uppercase tracking-[0.16em] text-sidebar-foreground/70">
        Ghana
      </span>
    </div>
  );
}
