import type { Metadata } from "next";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ShipmentForm } from "@/features/shipments/components/shipment-forms";
import { DIRECTIONS, managePermissionFor } from "@/features/shipments/constants";
import { clientOptions, scheduleOptions, shippingLineOptions, staffOptions } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "New booking" };

type Props = { searchParams: Promise<{ client?: string; direction?: string }> };

export default async function NewShipmentPage({ searchParams }: Props) {
  const guard = await checkPermission("shipments.manage_import", "shipments.manage_export");
  if (!guard.allowed) return <AccessDenied title="New booking" />;
  const { ctx } = guard;
  const { client, direction } = await searchParams;
  // Owner decision: officers book only their own direction.
  const directions = DIRECTIONS.filter((d) => hasPermission(ctx.permissions, managePermissionFor(d)));

  const db = await createClient();
  const [clients, lines, staff, schedules] = await Promise.all([
    clientOptions(db, ctx.company.id),
    shippingLineOptions(db, ctx.company.id),
    staffOptions(db, ctx.company.id),
    scheduleOptions(db, ctx.company.id),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Shipments"
        title="New booking"
        description="The reference (CFG-IMP-… / CFG-EXP-…) is assigned automatically. Milestones are added from your company's workflow templates."
      />
      <Card className="shadow-surface">
        <CardContent>
          <ShipmentForm
            mode="create"
            defaults={{
              clientId: clients.some((c) => c.value === client) ? client : undefined,
              direction: directions.find((d) => d === direction),
            }}
            directions={[...directions]}
            clients={clients}
            shippingLines={lines}
            staff={staff}
            schedules={schedules}
          />
        </CardContent>
      </Card>
    </div>
  );
}
