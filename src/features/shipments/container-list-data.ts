import "server-only";

import type { PdfCompany } from "@/features/invoices/pdf";
import type { createClient } from "@/lib/supabase/server";

import type { ContainerListData } from "./container-list";

type Db = Awaited<ReturnType<typeof createClient>>;

type EventRow = { container_id: string; event_type: string; occurred_at: string; location: string | null };

/** Staff: read through RLS (shipments.view in the company). */
export async function loadContainerList(db: Db, companyId: string, shipmentId: string): Promise<ContainerListData | null> {
  const { data: s } = await db
    .from("shipments")
    .select(
      "id, reference, direction, commodity, booking_reference, bill_of_lading_no, vessel_name, voyage_number, port_of_loading, port_of_discharge, etd, eta, clients(name), shipping_lines(name)",
    )
    .eq("id", shipmentId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!s) return null;
  const [linksRes, eventsRes] = await Promise.all([
    db.from("shipment_containers").select("container_id, seal_number, containers(container_number, size_type)").eq("shipment_id", s.id),
    db
      .from("container_events")
      .select("container_id, event_type, occurred_at, location")
      .eq("shipment_id", s.id)
      .is("voided_at", null)
      .order("occurred_at", { ascending: true })
      .order("id", { ascending: true }),
  ]);
  const latest = new Map<string, EventRow>();
  for (const e of (eventsRes.data ?? []) as EventRow[]) latest.set(e.container_id, e);
  const containers = (linksRes.data ?? [])
    .map((l) => {
      const ev = latest.get(l.container_id);
      return {
        number: l.containers?.container_number ?? "",
        sizeType: l.containers?.size_type ?? "",
        seal: l.seal_number,
        lastEvent: ev?.event_type ?? null,
        lastEventAt: ev?.occurred_at ?? null,
        location: ev?.location ?? null,
      };
    })
    .filter((c) => c.number)
    .sort((a, b) => a.number.localeCompare(b.number));
  return {
    reference: s.reference,
    direction: s.direction,
    client: s.clients?.name ?? "",
    commodity: s.commodity,
    bookingReference: s.booking_reference,
    billOfLading: s.bill_of_lading_no,
    shippingLine: s.shipping_lines?.name ?? null,
    vessel: s.vessel_name ? `${s.vessel_name}${s.voyage_number ? ` / ${s.voyage_number}` : ""}` : null,
    portOfLoading: s.port_of_loading,
    portOfDischarge: s.port_of_discharge,
    etd: s.etd,
    eta: s.eta,
    containers,
    generatedAt: new Date(),
  };
}

/** Client portal: client-safe functions only (their own, non-cancelled shipments). */
export async function loadPortalShipment(db: Db, shipmentId: string) {
  const [{ data: rows }, { data: containerRows }, { data: documents }] = await Promise.all([
    db.rpc("portal_get_shipment", { p_shipment_id: shipmentId }),
    db.rpc("portal_shipment_containers", { p_shipment_id: shipmentId }),
    db.rpc("portal_shipment_documents", { p_shipment_id: shipmentId }),
  ]);
  const s = rows?.[0];
  if (!s) return null;
  const list: ContainerListData = {
    reference: s.reference,
    direction: s.direction,
    client: s.client_name,
    commodity: s.commodity,
    bookingReference: s.booking_reference,
    billOfLading: s.bill_of_lading_no,
    shippingLine: s.shipping_line,
    vessel: s.vessel_name ? `${s.vessel_name}${s.voyage_number ? ` / ${s.voyage_number}` : ""}` : null,
    portOfLoading: s.port_of_loading,
    portOfDischarge: s.port_of_discharge,
    etd: s.etd,
    eta: s.eta,
    containers: (containerRows ?? []).map((c) => ({
      number: c.container_number,
      sizeType: c.size_type,
      seal: c.seal_number,
      lastEvent: c.last_event,
      lastEventAt: c.last_event_at,
      location: c.last_location,
    })),
    generatedAt: new Date(),
  };
  const company: PdfCompany = { name: s.company_name, legal_name: s.company_legal_name, address: s.company_address, phone: s.company_phone, email: s.company_email };
  return { shipment: s, list, company, documents: documents ?? [] };
}
