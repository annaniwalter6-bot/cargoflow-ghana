import { NextResponse, type NextRequest } from "next/server";

import { getAuthContext, logAuditEvent } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Client portal document download: a 60-second signed URL for a document on
 * one of the client's own, non-cancelled shipments. The lookup and the Storage
 * read are both checked in the database; every download is audited.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.status !== "client" || !UUID_RE.test(id)) return new NextResponse("Not found", { status: 404 });
  const db = await createClient();
  const { data: rows } = await db.rpc("portal_get_document", { p_document_id: id });
  const doc = rows?.[0];
  if (!doc) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await db.storage.from("shipment-documents").createSignedUrl(doc.storage_path, 60, { download: doc.file_name });
  if (error || !data?.signedUrl) return new NextResponse("Not found", { status: 404 });
  await logAuditEvent(doc.company_id, "app.portal_document_downloaded", { document_id: doc.id, shipment_id: doc.shipment_id });
  return NextResponse.redirect(new URL(data.signedUrl, request.nextUrl.origin));
}
