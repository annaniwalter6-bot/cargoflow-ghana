import { NextResponse, type NextRequest } from "next/server";

import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

/**
 * Downloads a shipment document via a 60-second signed URL. The metadata read
 * and the signed URL are both subject to RLS (documents.view in the company);
 * every download is written to the audit log.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.status !== "staff") return new NextResponse("Not found", { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });

  const db = await createClient();
  const { data: doc } = await db
    .from("shipment_documents")
    .select("id, storage_path, file_name, shipment_id")
    .eq("id", id)
    .eq("company_id", ctx.company.id)
    .maybeSingle();
  if (!doc) return new NextResponse("Not found", { status: 404 });

  const { data, error } = await db.storage.from("shipment-documents").createSignedUrl(doc.storage_path, 60, { download: doc.file_name });
  if (error || !data?.signedUrl) return new NextResponse("Not found", { status: 404 });

  await logAuditEvent(ctx.company.id, "app.document_downloaded", { document_id: doc.id, shipment_id: doc.shipment_id });
  return NextResponse.redirect(new URL(data.signedUrl, request.nextUrl.origin));
}
