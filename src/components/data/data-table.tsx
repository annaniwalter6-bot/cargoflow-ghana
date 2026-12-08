import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type SortDirection = "asc" | "desc";

export interface DataTableColumn<Row> {
  /** Stable key; also the sort key when `sortable` is set. */
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  sortable?: boolean;
  className?: string;
  headerClassName?: string;
  /** Right-align numeric columns (money, counts). */
  align?: "left" | "right";
}

export interface DataTableSort {
  key: string;
  direction: SortDirection;
}

interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => string;
  /** Accessible name for the table. */
  caption: string;
  /** Rendered instead of the table body when there are no rows. */
  empty: ReactNode;
  /**
   * Current server-side sort. Sorting is URL-driven so it works without
   * JavaScript and the query (not the browser) does the ordering.
   */
  sort?: DataTableSort;
  /** Builds the link for sorting by a column (required when any column is sortable). */
  sortHref?: (key: string, direction: SortDirection) => string;
  className?: string;
}

function SortHeader({
  column,
  sort,
  sortHref,
}: {
  column: DataTableColumn<unknown>;
  sort?: DataTableSort;
  sortHref: (key: string, direction: SortDirection) => string;
}) {
  const active = sort?.key === column.key;
  const nextDirection: SortDirection = active && sort?.direction === "asc" ? "desc" : "asc";
  const Icon = !active ? ArrowUpDown : sort?.direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <Link
      href={sortHref(column.key, nextDirection)}
      className={cn(
        "-mx-1 inline-flex items-center gap-1 rounded px-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        active && "text-foreground",
      )}
      scroll={false}
    >
      {column.header}
      <Icon className={cn("size-3.5", !active && "opacity-40")} aria-hidden="true" />
    </Link>
  );
}

/**
 * Compact, server-renderable data table. Filtering, sorting and pagination are
 * driven by URL search params and applied in the database query.
 */
export function DataTable<Row>({
  columns,
  rows,
  getRowKey,
  caption,
  empty,
  sort,
  sortHref,
  className,
}: DataTableProps<Row>) {
  if (rows.length === 0) return <>{empty}</>;

  return (
    <div className={cn("overflow-hidden rounded-lg border bg-card shadow-surface", className)}>
      <Table>
        <caption className="sr-only">{caption}</caption>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => {
              const active = sort?.key === column.key;
              return (
                <TableHead
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sort?.direction === "asc" ? "ascending" : "descending") : undefined}
                  className={cn(
                    "h-9 text-xs font-semibold uppercase tracking-wide text-muted-foreground",
                    column.align === "right" && "text-right",
                    column.headerClassName,
                  )}
                >
                  {column.sortable && sortHref ? (
                    <SortHeader column={column as DataTableColumn<unknown>} sort={sort} sortHref={sortHref} />
                  ) : (
                    column.header
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={getRowKey(row)}>
              {columns.map((column) => (
                <TableCell
                  key={column.key}
                  className={cn("py-2.5 text-sm", column.align === "right" && "text-right tabular", column.className)}
                >
                  {column.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Loading placeholder with the same footprint as a DataTable (used in loading.tsx). */
export function DataTableSkeleton({ columns = 5, rows = 6 }: { columns?: number; rows?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-surface" aria-busy="true" aria-label="Loading">
      <div className="flex gap-4 border-b bg-muted/40 px-3 py-2.5">
        {Array.from({ length: columns }, (_, i) => (
          <Skeleton key={i} className="h-3.5 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex gap-4 border-b px-3 py-3 last:border-b-0">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}
