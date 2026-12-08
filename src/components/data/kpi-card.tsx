import type { LucideIcon } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  title: string;
  icon: LucideIcon;
  /**
   * A real, database-derived value. When omitted the card states plainly that
   * it is awaiting operational data — never a made-up figure.
   */
  value?: string;
  /** Context for a real value, e.g. "Active client accounts". */
  caption?: string;
  /** The module/phase that will supply this metric (shown while awaiting data). */
  source?: string;
  /** Marks finance KPIs; the caller must only render these for financial roles. */
  financial?: boolean;
  className?: string;
}

export const AWAITING_DATA_LABEL = "Awaiting operational data";

export function KpiCard({ title, icon: Icon, value, caption, source, financial, className }: KpiCardProps) {
  const awaiting = value === undefined;
  return (
    <Card className={cn("gap-3 shadow-surface", className)} data-kpi={awaiting ? "awaiting" : "live"}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-[0.8125rem] font-medium text-muted-foreground">
          {title}
          {financial && <span className="sr-only"> (financial)</span>}
        </CardTitle>
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
      </CardHeader>
      <CardContent className="space-y-1">
        {awaiting ? (
          <>
            <p className="text-2xl font-semibold tracking-tight text-muted-foreground/60" aria-hidden="true">
              —
            </p>
            <p className="text-xs font-medium text-muted-foreground">{AWAITING_DATA_LABEL}</p>
            {source && <p className="text-xs text-muted-foreground/80">{source}</p>}
          </>
        ) : (
          <>
            <p className="tabular text-2xl font-semibold tracking-tight">{value}</p>
            {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
