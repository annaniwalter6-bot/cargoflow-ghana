import { NextResponse } from "next/server";

import { invoicePdfFileName, renderInvoicePdf } from "@/features/invoices/pdf";
import { loadPortalInvoice } from "@/features/portal/invoices";
import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

/**
 * Client portal invoice PDF. Only portal users, and only for their own issued
 * invoices (enforced by the portal database functions); anything else is 404.
 * Downloads are written to the audit log.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.status !== "client") return new NextResponse("Not found", { status: 404 });
  const db = await createClient();
  const detail = await loadPortalInvoice(db, id);
  if (!detail) return new NextResponse("Not found", { status: 404 });

  const pdf = renderInvoicePdf(detail.bundle, detail.company);
  await logAuditEvent(ctx.company.id, "app.portal_invoice_pdf_downloaded", {
    invoice_id: detail.bundle.invoice.id,
    invoice_number: detail.bundle.invoice.invoice_number,
  });
  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoicePdfFileName(detail.bundle)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
