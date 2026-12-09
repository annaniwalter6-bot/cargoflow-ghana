import { NextResponse } from "next/server";

import { loadPayment } from "@/features/payments/queries";
import { receiptFileName, renderReceiptPdf } from "@/features/payments/receipt-pdf";
import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Downloads a payment receipt as PDF. Staff with finance.view only (RLS
 * re-enforces); printed from stored data; reversed receipts are watermarked.
 * Every download is written to the audit log.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.status !== "staff" || !hasPermission(ctx.permissions, "finance.view") || !UUID_RE.test(id)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const db = await createClient();
  const [bundle, { data: company }] = await Promise.all([
    loadPayment(db, ctx.company.id, id),
    db.from("companies").select("name, legal_name, address, phone, email, tin").eq("id", ctx.company.id).maybeSingle(),
  ]);
  if (!bundle) return new NextResponse("Not found", { status: 404 });

  const pdf = renderReceiptPdf(bundle, company ?? { name: ctx.company.name });
  await logAuditEvent(ctx.company.id, "app.receipt_pdf_downloaded", {
    payment_id: bundle.payment.id,
    receipt_number: bundle.payment.receipt_number,
    status: bundle.payment.status,
  });
  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${receiptFileName(bundle)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
