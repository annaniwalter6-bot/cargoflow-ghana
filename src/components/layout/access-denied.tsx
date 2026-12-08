import Link from "next/link";
import { ShieldOff } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

/**
 * Shown when a signed-in staff member opens a page their role does not allow.
 * Deliberately reveals nothing about the page's data.
 */
export function AccessDenied({ title = "Access denied" }: { title?: string }) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} />
      <EmptyState
        icon={ShieldOff}
        title="You do not have permission to view this page"
        description="Your role does not include access to this area. If you need it for your work, ask your company administrator to review your role."
        action={
          <Button asChild variant="outline" className="h-9">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        }
      />
    </div>
  );
}
