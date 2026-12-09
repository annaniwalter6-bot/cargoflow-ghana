"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, PAYMENT_STATUSES, PAYMENT_STATUS_LABELS } from "../constants";
import type { PaymentListParams } from "../schemas";

const selectClass =
  "h-9 rounded-md border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30";

/** URL-driven payment filters (the server applies them in the query). Works as a GET form without JS. */
export function PaymentFilters({ params, clients }: { params: PaymentListParams; clients: { value: string; label: string }[] }) {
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

  const anyFilter = params.q || params.status || params.method || params.clientId || params.from || params.to;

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
          placeholder="Receipt no., reference, client"
          aria-label="Search payments"
          className="h-9 pl-8"
          onChange={(e) => {
            setQ(e.target.value);
            if (timer.current) clearTimeout(timer.current);
            const value = e.target.value.trim();
            timer.current = setTimeout(() => go({ q: value }), 300);
          }}
        />
      </div>
      <select name="client" aria-label="Filter by client" className={`${selectClass} lg:max-w-56`} defaultValue={params.clientId} onChange={(e) => go({ client: e.target.value })}>
        <option value="">All clients</option>
        {clients.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <select name="method" aria-label="Filter by method" className={selectClass} defaultValue={params.method} onChange={(e) => go({ method: e.target.value })}>
        <option value="">All methods</option>
        {PAYMENT_METHODS.map((m) => (
          <option key={m} value={m}>
            {PAYMENT_METHOD_LABELS[m]}
          </option>
        ))}
      </select>
      <select name="status" aria-label="Filter by status" className={selectClass} defaultValue={params.status} onChange={(e) => go({ status: e.target.value })}>
        <option value="">All statuses</option>
        {PAYMENT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {PAYMENT_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="pay-from" type="date" name="from" defaultValue={params.from} className="h-9 w-[9.5rem]" aria-label="Received from" onChange={(e) => go({ from: e.target.value })} />
        <span className="text-xs text-muted-foreground" aria-hidden="true">to</span>
        <Input id="pay-to" type="date" name="to" defaultValue={params.to} className="h-9 w-[9.5rem]" aria-label="Received to" onChange={(e) => go({ to: e.target.value })} />
      </div>
      {anyFilter && (
        <Button
          type="button"
          variant="ghost"
          className="h-9 text-muted-foreground"
          onClick={() => {
            setQ("");
            go({ q: "", status: "", method: "", client: "", from: "", to: "" });
          }}
        >
          <X className="size-4" aria-hidden="true" />
          Clear
        </Button>
      )}
    </form>
  );
}
