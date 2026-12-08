import type { Metadata } from "next";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { shippingLineOptions } from "@/features/shipments/queries";
import { ScheduleForm } from "@/features/vessels/components/vessel-forms";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Add vessel schedule" };

export default async function NewSchedulePage() {
  const guard = await checkPermission("vessels.manage");
  if (!guard.allowed) return <AccessDenied title="Add vessel schedule" />;
  const db = await createClient();
  const lines = await shippingLineOptions(db, guard.ctx.company.id);
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader eyebrow="Vessel schedules" title="Add vessel schedule" description="One row per vessel voyage at a port. Times are GMT (Ghana time)." />
      <Card className="shadow-surface">
        <CardContent>
          <ScheduleForm defaults={{}} shippingLines={lines} />
        </CardContent>
      </Card>
    </div>
  );
}
