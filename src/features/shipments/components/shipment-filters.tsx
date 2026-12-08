"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { DIRECTION_LABELS, DIRECTIONS, PRIORITIES, PRIORITY_LABELS, SHIPMENT_STATUS_LABELS, SHIPMENT_STATUSES } from "../constants";
import type { ShipmentListParams } from "../schemas";

const selectClass =
  "h-9 rounded-md border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30";

/** URL-driven filters (server applies them in the query). Works as a GET form without JS. */
export function ShipmentFilters({ params, clients }: { params: ShipmentListParams; clients: { value: string; label: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(params.q);
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function go(updates: Record<string, string>) {
    const sp = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(updates)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    sp.delete("page");
    const s = sp.toString();
    startTransition(() => router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false }));
  }

  const anyFilter = params.q || params.direction || params.status || params.priority || params.clientId;

  return (
    <form
      role="search"
      method="get"
      className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center"
      onSubmit={(e) => {
        e.preventDefault();
        go({ q: q.trim() });
      }}
    >
      <div className="relative w-full lg:max-w-xs">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          name="q"
          value={q}
          maxLength={100}
          placeholder="Reference, commodity, booking, B/L, vessel"
          aria-label="Search shipments"
          className="h-9 pl-8"
          onChange={(e) => {
            setQ(e.target.value);
            if (timer.current) clearTimeout(timer.current);
            const value = e.target.value.trim();
            timer.current = setTimeout(() => go({ q: value }), 300);
          }}
        />
      </div>
      <select name="direction" aria-label="Filter by direction" className={selectClass} defaultValue={params.direction} onChange={(e) => go({ direction: e.target.value })}>
        <option value="">All directions</option>
        {DIRECTIONS.map((d) => (
          <option key={d} value={d}>
            {DIRECTION_LABELS[d]}
          </option>
        ))}
      </select>
      <select name="status" aria-label="Filter by status" className={selectClass} defaultValue={params.status} onChange={(e) => go({ status: e.target.value })}>
        <option value="">All statuses</option>
        <option value="active">Active (not completed or cancelled)</option>
        {SHIPMENT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {SHIPMENT_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <select name="priority" aria-label="Filter by priority" className={selectClass} defaultValue={params.priority} onChange={(e) => go({ priority: e.target.value })}>
        <option value="">All priorities</option>
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_LABELS[p]}
          </option>
        ))}
      </select>
      <select name="client" aria-label="Filter by client" className={`${selectClass} lg:max-w-56`} defaultValue={params.clientId} onChange={(e) => go({ client: e.target.value })}>
        <option value="">All clients</option>
        {clients.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      {anyFilter && (
        <Button
          type="button"
          variant="ghost"
          className="h-9 text-muted-foreground"
          onClick={() => {
            setQ("");
            go({ q: "", direction: "", status: "", priority: "", client: "" });
          }}
        >
          <X className="size-4" aria-hidden="true" />
          Clear
        </Button>
      )}
    </form>
  );
}
