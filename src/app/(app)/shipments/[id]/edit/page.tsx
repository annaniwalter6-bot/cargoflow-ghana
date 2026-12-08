import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ShipmentForm } from "@/features/shipments/components/shipment-forms";
import { managePermissionFor, type Direction } from "@/features/shipments/constants";
import { clientOptions, scheduleOptions, shippingLineOptions, staffOptions } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit shipment" };

type Props = { params: Promise<{ id: string }> };

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export default async function EditShipmentPage({ params }: Props) {
  const guard = await checkPermission("shipments.view");
  if (!guard.allowed) return <AccessDenied title="Edit shipment" />;
  const { ctx } = guard;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = await createClient();
  const { data: s } = await db.from("shipments").select("*").eq("id", id).eq("company_id", ctx.company.id).maybeSingle();
  if (!s) notFound();
  if (!hasPermission(ctx.permissions, managePermissionFor(s.direction as Direction))) return <AccessDenied title="Edit shipment" />;
  if (s.status === "completed" || s.status === "cancelled") {
    return (
      <div className="space-y-6">
        <PageHeader title={`Edit ${s.reference}`} description="Completed and cancelled shipments are locked and cannot be edited." />
      </div>
    );
  }

  const [clients, lines, staff, schedules] = await Promise.all([
    clientOptions(db, ctx.company.id, s.client_id),
    shippingLineOptions(db, ctx.company.id),
    staffOptions(db, ctx.company.id),
    scheduleOptions(db, ctx.company.id, s.vessel_schedule_id),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader eyebrow="Shipments" title={`Edit ${s.reference}`} description={s.status === "booked" ? undefined : "The client can only be changed while the shipment is booked."} />
      <Card className="shadow-surface">
        <CardContent>
          <ShipmentForm
            mode="edit"
            shipmentId={s.id}
            directions={[]}
            defaults={{
              direction: s.direction,
              clientId: s.client_id,
              loadType: s.load_type,
              priority: s.priority,
              bookingReference: str(s.booking_reference),
              commodity: s.commodity,
              quantity: str(s.quantity),
              quantityUnit: str(s.quantity_unit),
              grossWeightKg: str(s.gross_weight_kg),
              volumeCbm: str(s.volume_cbm),
              shippingLineId: str(s.shipping_line_id),
              vesselScheduleId: str(s.vessel_schedule_id),
              vesselName: str(s.vessel_name),
              voyageNumber: str(s.voyage_number),
              portOfLoading: str(s.port_of_loading),
              portOfDischarge: str(s.port_of_discharge),
              finalDestination: str(s.final_destination),
              shipmentDate: str(s.shipment_date),
              etd: str(s.etd),
              eta: str(s.eta),
              ata: str(s.ata),
              incoterm: str(s.incoterm),
              billOfLadingNo: str(s.bill_of_lading_no),
              assignedTo: str(s.assigned_to),
              internalNotes: str(s.internal_notes),
            }}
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
