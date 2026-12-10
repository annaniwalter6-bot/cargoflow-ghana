import { NextResponse } from "next/server";

import { loadShipmentReport } from "@/features/reports/queries";
import { renderShipmentReportPdf, shipmentReportFileName } from "@/features/reports/shipment-report";
import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Per-shipment report (PDF). Staff with report access only; the financial
 * section is added for finance roles (the database function re-checks
 * finance.view). `?finance=0` leaves it out, e.g. to share with operations.
 * Every download is written to the audit log.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (
    ctx.status !== "staff" ||
    !UUID_RE.test(id) ||
    !hasAnyPermission(ctx.permissions, ["reports.operational.view", "reports.financial.view"])
  ) {
    return new NextResponse("Not found", { status: 404 });
  }
  const wantsFinance = new URL(request.url).searchParams.get("finance") !== "0";
  const includeFinance =
    wantsFinance && hasPermission(ctx.permissions, "reports.financial.view") && hasPermission(ctx.permissions, "finance.view");
  const db = await createClient();
  const [data, { data: company }] = await Promise.all([
    loadShipmentReport(db, ctx.company.id, id, { includeFinance, generatedBy: ctx.profile.fullName || ctx.profile.email }),
    db.from("companies").select("name, legal_name, address, phone, email, tin").eq("id", ctx.company.id).maybeSingle(),
  ]);
  if (!data) return new NextResponse("Not found", { status: 404 });

  const pdf = renderShipmentReportPdf(data, company ?? { name: ctx.company.name });
  await logAuditEvent(ctx.company.id, "app.shipment_report_downloaded", {
    shipment_id: id,
    reference: data.reference,
    with_financials: Boolean(data.financials),
  });
  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${shipmentReportFileName(data.reference)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
