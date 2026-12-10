import { cn } from "@/lib/utils";

/**
 * CargoFlow mark: a container vessel with stacked boxes on the water.
 *
 * `motion`:
 * - "none" (default): still;
 * - "hover": it moves only while the pointer is over the mark;
 * - "always": the vessel rides the swell continuously and the water flows (used everywhere the logo appears).
 * Every motion stops for people who prefer reduced motion (see globals.css).
 */
export function BrandMark({ className, motion = "none" }: { className?: string; motion?: "none" | "hover" | "always" }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      data-motion={motion}
      className={cn("brand-mark size-8 shrink-0", className)}
    >
      <rect width="32" height="32" rx="7" fill="#1f5bd8" />
      <g className="brand-vessel">
        {/* Containers: top row of one, deck row of two (the original two-block mark, now on board). */}
        <rect x="10.5" y="7.5" width="8" height="4.6" rx="1" fill="#ffffff" fillOpacity="0.85" />
        <rect x="7.5" y="12.9" width="8" height="4.6" rx="1" fill="#ffffff" />
        <rect x="16.3" y="12.9" width="8" height="4.6" rx="1" fill="#ffffff" fillOpacity="0.62" />
        {/* Hull with a raked bow to the right. */}
        <path
          d="M5 18.4h22.6a.6.6 0 0 1 .55.84l-1.9 4.2a1.6 1.6 0 0 1-1.46.96H8.2a1.6 1.6 0 0 1-1.5-1.05L4.45 19.2a.6.6 0 0 1 .55-.8Z"
          fill="#ffffff"
        />
        <path d="M8.4 21.2h13.6" stroke="#1f5bd8" strokeOpacity="0.35" strokeWidth="0.9" strokeLinecap="round" />
      </g>
      {/* Water: a wave line whose dashes flow astern when animated. */}
      <path
        className="brand-water"
        d="M5.6 26.8q2.1-1.5 4.2 0t4.2 0t4.2 0t4.2 0t4.2 0"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.55"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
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
