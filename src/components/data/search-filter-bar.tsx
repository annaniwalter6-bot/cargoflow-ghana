"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
}

interface SearchFilterBarProps {
  /** Current values, read on the server from the URL (source of truth). */
  q: string;
  status: string;
  searchPlaceholder?: string;
  /** Status options; the first should normally be "All" with an empty value. */
  statusOptions?: FilterOption[];
  className?: string;
}

/**
 * Keeps `q` and `status` in the URL so filtered views are shareable and the
 * server applies the filter in the database query. Works as a plain GET form
 * without JavaScript; with JavaScript it updates the URL as the user types.
 */
export function SearchFilterBar({
  q,
  status,
  searchPlaceholder = "Search…",
  statusOptions,
  className,
}: SearchFilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState(q);
  const [isPending, startTransition] = useTransition();
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The input owns its text while mounted (syncing from `q` mid-typing would
  // drop keystrokes); the page passes `key` to reset it on a fresh navigation.
  useEffect(
    () => () => {
      if (debounce.current) clearTimeout(debounce.current);
    },
    [],
  );

  function navigate(updates: Record<string, string>) {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page"); // a new filter always starts at the first page
    const search = params.toString();
    startTransition(() => router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false }));
  }

  function onQueryChange(value: string) {
    setQuery(value);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => navigate({ q: value.trim() }), 300);
  }

  return (
    <form
      role="search"
      method="get"
      className={cn("flex flex-col gap-2 sm:flex-row sm:items-center", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (debounce.current) clearTimeout(debounce.current);
        navigate({ q: query.trim() });
      }}
    >
      <div className="relative w-full sm:max-w-xs">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          name="q"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label="Search"
          maxLength={100}
          className="h-9 pl-8"
        />
      </div>

      {statusOptions && statusOptions.length > 0 && (
        <select
          name="status"
          aria-label="Filter by status"
          value={status}
          onChange={(e) => navigate({ status: e.target.value })}
          className="h-9 rounded-md border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 sm:w-40"
        >
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}

      {(q || status) && (
        <Button
          type="button"
          variant="ghost"
          className="h-9 text-muted-foreground"
          onClick={() => {
            setQuery("");
            navigate({ q: "", status: "" });
          }}
        >
          <X className="size-4" aria-hidden="true" />
          Clear
        </Button>
      )}

      <span className="sr-only" role="status" aria-live="polite">
        {isPending ? "Updating results" : ""}
      </span>
    </form>
  );
}
