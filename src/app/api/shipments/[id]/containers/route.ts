import { NextResponse } from "next/server";

import { containerListFileName, renderContainerListPdf } from "@/features/shipments/container-list";
import { loadContainerList } from "@/features/shipments/container-list-data";
import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Container list (PDF) for staff who can view shipments. Audited. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.status !== "staff" || !UUID_RE.test(id) || !hasPermission(ctx.permissions, "shipments.view")) {
    return new NextResponse("Not found", { status: 404 });
  }
  const db = await createClient();
  const [data, { data: company }] = await Promise.all([
    loadContainerList(db, ctx.company.id, id),
    db.from("companies").select("name, legal_name, address, phone, email").eq("id", ctx.company.id).maybeSingle(),
  ]);
  if (!data) return new NextResponse("Not found", { status: 404 });
  const pdf = renderContainerListPdf(data, company ?? { name: ctx.company.name });
  await logAuditEvent(ctx.company.id, "app.container_list_downloaded", { shipment_id: id, reference: data.reference, containers: data.containers.length });
  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${containerListFileName(data.reference)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
