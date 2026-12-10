import "server-only";

import { PARTY_ROLE_LABELS } from "@/features/bookings/constants";
import { COMPLIANCE_STAGE_LABELS, DECLARATION_STATUS_LABELS, labelOf } from "@/features/compliance/constants";
import { invoiceStatusLabel } from "@/features/invoices/constants";
import { PAPERWORK_STEPS, VGM_STATUS_LABELS, label as paperLabel } from "@/features/paperwork/constants";
import {
  CONTAINER_EVENT_LABELS,
  DIRECTION_LABELS,
  LOAD_TYPE_LABELS,
  MILESTONE_STATUS_LABELS,
  SHIPMENT_STATUS_LABELS,
  label,
} from "@/features/shipments/constants";
import { profileNames } from "@/features/shipments/queries";
import type { createClient } from "@/lib/supabase/server";

import type { ShipmentReportData } from "./shipment-report";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Shape returned by public.shipment_financials (numbers as JSON numbers). */
export interface ShipmentFinancials {
  revenue_base: number;
  cost_base: number;
  margin_base: number;
  margin_pct: number | null;
  tax_base: number;
  invoiced_base: number;
  outstanding_base: number;
  disbursements_paid_base: number;
  disbursements_invoiced_base: number;
  invoices: { id: string; invoice_number: string; issue_date: string | null; currency: string; subtotal_services: number; total: number; balance_due: number; status: string }[];
  expenses: { id: string; expense_number: string; incurred_on: string; category_name: string; supplier_name: string | null; description: string; currency: string; amount: number; is_disbursement: boolean; amount_base: number }[];
}

export async function shipmentFinancials(db: Db, shipmentId: string): Promise<ShipmentFinancials | null> {
  const { data, error } = await db.rpc("shipment_financials", { p_shipment_id: shipmentId });
  if (error || !data) return null;
  return data as unknown as ShipmentFinancials;
}

/** Everything the per-shipment report shows, read with the caller's permissions (RLS applies). */
export async function loadShipmentReport(
  db: Db,
  companyId: string,
  shipmentId: string,
  opts: { includeFinance: boolean; generatedBy: string },
): Promise<ShipmentReportData | null> {
  const { data: s } = await db
    .from("shipments")
    .select("*, clients(name), shipping_lines(name)")
    .eq("id", shipmentId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!s) return null;

  const [tracking, vgm, milestones, parties, compliance, paper, financials] = await Promise.all([
    db.from("shipment_container_tracking").select("shipment_container_id, container_number, size_type, seal_number, last_event").eq("shipment_id", s.id).order("container_number"),
    db.from("container_vgm").select("shipment_container_id, status, gross_mass_kg").eq("shipment_id", s.id),
    db.from("shipment_milestones").select("name, status, completed_at, sort_order").eq("shipment_id", s.id).order("sort_order").order("created_at"),
    db.from("shipment_parties").select("role, name").eq("shipment_id", s.id).order("created_at"),
    db.rpc("shipment_compliance", { p_company_id: companyId }).select("declaration_number, declaration_status, customs_released_on, stage").eq("shipment_id", s.id).maybeSingle(),
    db.from("shipment_documentation").select("*").eq("shipment_id", s.id).maybeSingle(),
    opts.includeFinance ? shipmentFinancials(db, s.id) : Promise.resolve(null),
  ]);
  const vgmBy = new Map((vgm.data ?? []).map((v) => [v.shipment_container_id, v]));
  const names = await profileNames(db, [s.assigned_to]);
  const c = compliance.data;

  return {
    reference: s.reference,
    direction: DIRECTION_LABELS[s.direction as "import" | "export"] ?? s.direction,
    loadType: (LOAD_TYPE_LABELS as Record<string, string>)[s.load_type] ?? s.load_type,
    status: label(SHIPMENT_STATUS_LABELS, s.status),
    client: s.clients?.name ?? "-",
    commodity: s.commodity,
    bookingReference: s.booking_reference,
    shippingLine: s.shipping_lines?.name ?? null,
    billOfLading: s.bill_of_lading_no,
    vessel: s.vessel_name ? `${s.vessel_name}${s.voyage_number ? ` / ${s.voyage_number}` : ""}` : null,
    portOfLoading: s.port_of_loading,
    portOfDischarge: s.port_of_discharge,
    etd: s.etd,
    eta: s.eta,
    ata: s.ata,
    owner: s.assigned_to ? (names.get(s.assigned_to) ?? null) : null,
    openedAt: s.created_at,
    completedAt: s.completed_at,
    containers: (tracking.data ?? []).map((t) => {
      const v = vgmBy.get(t.shipment_container_id ?? "");
      return {
        number: t.container_number ?? "-",
        sizeType: t.size_type ?? "-",
        seal: t.seal_number,
        lastEvent: t.last_event ? label(CONTAINER_EVENT_LABELS, t.last_event) : null,
        vgm: v ? `${paperLabel(VGM_STATUS_LABELS, v.status)}${v.gross_mass_kg !== null ? ` · ${Number(v.gross_mass_kg).toLocaleString("en-GH")} kg` : ""}` : null,
      };
    }),
    milestones: (milestones.data ?? []).map((m) => ({ name: m.name, status: label(MILESTONE_STATUS_LABELS, m.status), completedAt: m.completed_at })),
    customs: {
      declaration: c?.declaration_number ?? null,
      status: c?.declaration_status ? labelOf(DECLARATION_STATUS_LABELS, c.declaration_status) : null,
      releasedOn: c?.customs_released_on ?? null,
      stage: c?.stage ? labelOf(COMPLIANCE_STAGE_LABELS, c.stage) : null,
    },
    paperwork: PAPERWORK_STEPS.map((p) => ({ label: p.label, date: paper.data?.[p.key] ?? null })),
    parties: (parties.data ?? []).map((p) => ({ role: (PARTY_ROLE_LABELS as Record<string, string>)[p.role] ?? p.role, name: p.name })),
    financials: financials
      ? {
          revenue: Number(financials.revenue_base),
          cost: Number(financials.cost_base),
          margin: Number(financials.margin_base),
          marginPct: financials.margin_pct === null ? null : Number(financials.margin_pct),
          invoiced: Number(financials.invoiced_base),
          outstanding: Number(financials.outstanding_base),
          disbursementsPaid: Number(financials.disbursements_paid_base),
          disbursementsInvoiced: Number(financials.disbursements_invoiced_base),
          invoices: financials.invoices.map((i) => ({
            number: i.invoice_number,
            date: i.issue_date,
            currency: i.currency,
            total: Number(i.total),
            balance: Number(i.balance_due),
            status: invoiceStatusLabel(i.status),
          })),
          expenses: financials.expenses.map((e) => ({
            number: e.expense_number,
            date: e.incurred_on,
            category: e.is_disbursement ? `${e.category_name} (disbursement)` : e.category_name,
            description: e.description,
            amountBase: Number(e.amount_base),
          })),
        }
      : undefined,
    generatedBy: opts.generatedBy,
    generatedAt: new Date(),
  };
}
