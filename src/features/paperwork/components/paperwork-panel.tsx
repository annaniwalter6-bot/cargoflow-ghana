import { Check, FileCheck2, Scale } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { BL_RELEASE_LABELS, PAPERWORK_STEPS, VGM_ENABLED, VGM_METHOD_LABELS, VGM_STATUS_LABELS, VGM_STATUS_TONES, label, type VgmStatus } from "../constants";
import { PaperworkForm, VgmForm } from "./paperwork-forms";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string | null | undefined) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : null);

/** Case-file tab: the paperwork sent to the shipping line, and VGM per container when VGM_ENABLED. */
export async function PaperworkPanel({ shipmentId, direction, locked, canManage }: { shipmentId: string; direction: string; locked: boolean; canManage: boolean }) {
  const db = await createClient();
  const [trackingRes, vgmRes, docRes] = await Promise.all([
    db.from("shipment_container_tracking").select("shipment_container_id, container_number, size_type, seal_number").eq("shipment_id", shipmentId).order("container_number"),
    db.from("container_vgm").select("*").eq("shipment_id", shipmentId),
    db.from("shipment_documentation").select("*").eq("shipment_id", shipmentId).maybeSingle(),
  ]);
  const tracking = trackingRes.data ?? [];
  const vgms = new Map((vgmRes.data ?? []).map((v) => [v.shipment_container_id, v]));
  const paper = docRes.data;
  const editable = canManage && !locked;

  return (
    <div className="space-y-4">
      <Card className="shadow-surface">
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileCheck2 className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="text-sm">Shipping-line paperwork</CardTitle>
          </div>
          <CardDescription>Shipping instruction and bill of lading. Dates only.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="grid gap-2 sm:grid-cols-4" aria-label="Paperwork steps">
            {PAPERWORK_STEPS.map((s) => {
              const date = paper?.[s.key] ?? null;
              return (
                <li key={s.key} className={cn("rounded-md border px-3 py-2 text-sm", date ? "border-success/30 bg-success-soft" : "bg-muted/30")} data-testid="paperwork-step">
                  <p className="flex items-center gap-1.5 font-medium">
                    {date && <Check className="size-3.5 text-success" aria-hidden="true" />}
                    {s.label}
                  </p>
                  <p className="text-xs text-muted-foreground">{fmt(date) ?? "Not yet"}</p>
                </li>
              );
            })}
          </ol>
          {(paper?.si_reference || paper?.bl_release_type || paper?.notes) && (
            <p className="text-sm text-muted-foreground">
              {[paper?.si_reference ? `SI ${paper.si_reference}` : null, paper?.bl_release_type ? label(BL_RELEASE_LABELS, paper.bl_release_type) : null, paper?.notes].filter(Boolean).join(" · ")}
            </p>
          )}
          {editable && (
            <details className="rounded-md border border-dashed p-3">
              <summary className="cursor-pointer text-sm font-medium">Update paperwork</summary>
              <div className="pt-3">
                <PaperworkForm
                  shipmentId={shipmentId}
                  initial={
                    paper
                      ? {
                          siSubmittedOn: paper.si_submitted_on ?? "",
                          siReference: paper.si_reference ?? "",
                          draftBlReceivedOn: paper.draft_bl_received_on ?? "",
                          draftBlApprovedOn: paper.draft_bl_approved_on ?? "",
                          blIssuedOn: paper.bl_issued_on ?? "",
                          blReleaseType: paper.bl_release_type ?? "",
                          notes: paper.notes ?? "",
                        }
                      : undefined
                  }
                />
              </div>
            </details>
          )}
        </CardContent>
      </Card>

      {VGM_ENABLED && (
      <Card className="shadow-surface">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Scale className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="text-sm">VGM per container</CardTitle>
          </div>
          <CardDescription>
            {direction === "export"
              ? "Field officers record the weighbridge weight; documentation submits it and records the shipping line's verification."
              : "VGM is normally the exporter's responsibility; record it here only if you handle it for this import."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tracking.length === 0 ? (
            <p className="text-sm text-muted-foreground">No containers on this case yet. Field officers add them from Depot Entry.</p>
          ) : (
            <ul className="space-y-3" aria-label="VGM per container">
              {tracking.map((c) => {
                const v = vgms.get(c.shipment_container_id ?? "");
                const status = (v?.status ?? "draft") as VgmStatus;
                return (
                  <li key={c.shipment_container_id} className="space-y-3 rounded-md border p-3" data-testid="vgm-container">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular font-mono font-semibold">{c.container_number}</span>
                      <span className="text-xs text-muted-foreground">
                        {c.size_type}
                        {c.seal_number ? ` · seal ${c.seal_number}` : ""}
                      </span>
                      <StatusBadge tone={v ? VGM_STATUS_TONES[status] : "neutral"} label={v ? VGM_STATUS_LABELS[status] : "No weight yet"} />
                      {v && (
                        <span className="text-xs text-muted-foreground">
                          {[
                            v.gross_mass_kg !== null ? `${Number(v.gross_mass_kg).toLocaleString("en-GH")} kg` : null,
                            v.method ? label(VGM_METHOD_LABELS, v.method) : null,
                            v.weighbridge_ticket ? `ticket ${v.weighbridge_ticket}` : null,
                            v.signatory_name ? `signed by ${v.signatory_name}` : null,
                            v.submitted_on ? `submitted ${fmt(v.submitted_on)}` : null,
                            v.accepted_on ? `verified ${fmt(v.accepted_on)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </div>
                    {v?.status === "rejected" && v.rejection_reason && <p className="text-sm text-danger">Rejected: {v.rejection_reason}</p>}
                    {editable && c.shipment_container_id && c.container_number && (
                      <details className="rounded-md border border-dashed p-3">
                        <summary className="cursor-pointer text-sm font-medium">{v ? "Update VGM" : "Record VGM"}</summary>
                        <div className="pt-3">
                          <VgmForm
                            shipmentId={shipmentId}
                            shipmentContainerId={c.shipment_container_id}
                            containerNumber={c.container_number}
                            initial={
                              v
                                ? {
                                    id: v.id,
                                    grossMassKg: v.gross_mass_kg !== null ? String(v.gross_mass_kg) : "",
                                    method: v.method ?? "",
                                    weighbridgeTicket: v.weighbridge_ticket ?? "",
                                    weighedOn: v.weighed_on ?? "",
                                    signatoryName: v.signatory_name ?? "",
                                    status: v.status,
                                    submittedOn: v.submitted_on ?? "",
                                    rejectionReason: v.rejection_reason ?? "",
                                    notes: v.notes ?? "",
                                  }
                                : undefined
                            }
                          />
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
}
