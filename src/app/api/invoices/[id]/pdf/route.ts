import { NextResponse } from "next/server";

import { invoicePdfFileName, renderInvoicePdf } from "@/features/invoices/pdf";
import { loadInvoice } from "@/features/invoices/queries";
import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Downloads an invoice as PDF. Staff with invoices.view only (RLS re-enforces);
 * everything printed is read from the database. Unissued invoices are watermarked
 * DRAFT. Every download is written to the audit log.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "invoices.view") || !UUID_RE.test(id)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const db = await createClient();
  const [bundle, { data: company }] = await Promise.all([
    loadInvoice(db, ctx.company.id, id),
    db.from("companies").select("name, legal_name, address, phone, email, tin").eq("id", ctx.company.id).maybeSingle(),
  ]);
  if (!bundle) return new NextResponse("Not found", { status: 404 });

  const pdf = renderInvoicePdf(bundle, company ?? { name: ctx.company.name });
  const fileName = invoicePdfFileName(bundle);
  await logAuditEvent(ctx.company.id, "app.invoice_pdf_downloaded", {
    invoice_id: bundle.invoice.id,
    invoice_number: bundle.invoice.invoice_number,
    status: bundle.invoice.status,
  });

  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
