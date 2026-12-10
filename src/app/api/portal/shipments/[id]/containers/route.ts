import { NextResponse } from "next/server";

import { containerListFileName, renderContainerListPdf } from "@/features/shipments/container-list";
import { loadPortalShipment } from "@/features/shipments/container-list-data";
import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Container list (PDF) in the client portal: only the client's own,
 * non-cancelled shipments (enforced by the portal database functions).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.status !== "client" || !UUID_RE.test(id)) return new NextResponse("Not found", { status: 404 });
  const db = await createClient();
  const detail = await loadPortalShipment(db, id);
  if (!detail) return new NextResponse("Not found", { status: 404 });
  const pdf = renderContainerListPdf(detail.list, detail.company);
  await logAuditEvent(ctx.company.id, "app.portal_container_list_downloaded", { shipment_id: id, reference: detail.list.reference });
  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${containerListFileName(detail.list.reference)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
