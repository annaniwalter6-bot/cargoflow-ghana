import { DataTableSkeleton } from "@/components/data/data-table";
import { Skeleton } from "@/components/ui/skeleton";

export default function ClientsLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-6 w-40" />
      </div>
      <Skeleton className="h-9 w-full max-w-xs" />
      <DataTableSkeleton columns={5} />
    </div>
  );
}
