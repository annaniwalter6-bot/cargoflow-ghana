import { ClipboardCheck, FileBadge, ShieldCheck } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

import {
  CLEARANCE_FIELDS,
  COMPLIANCE_STAGE_LABELS,
  COMPLIANCE_STAGE_TONES,
  DECLARATION_STATUS_LABELS,
  DECLARATION_STATUS_TONES,
  DECLARATION_TYPE_LABELS,
  PERMIT_STATUS_LABELS,
  PERMIT_STATUS_TONES,
  PERMIT_TYPE_LABELS,
  labelOf,
  type ComplianceStage,
  type DeclarationStatus,
  type PermitStatus,
} from "../constants";
import { ClearanceForm, DeclarationForm, EditDeclarationToggle, EditPermitToggle, PermitForm, RemoveRecordButton } from "./compliance-forms";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : null);
const s = (v: string | null | undefined) => v ?? "";

function Panel({ id, title, description, icon: Icon, children }: { id: string; title: string; description: string; icon: typeof ShieldCheck; children: React.ReactNode }) {
  return (
    <Card className="shadow-surface" aria-labelledby={id}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Icon className="size-4 text-primary" aria-hidden="true" />
          <CardTitle id={id} className="text-sm">
            {title}
          </CardTitle>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

/** The "Customs & port" tab of a shipment case file. */
export async function CustomsPanel({
  companyId,
  shipmentId,
  direction,
  cancelled,
  canManage,
}: {
  companyId: string;
  shipmentId: string;
  direction: "import" | "export";
  cancelled: boolean;
  canManage: boolean;
}) {
  const db = await createClient();
  const [declRes, permitRes, clearanceRes, overviewRes, docsRes] = await Promise.all([
    db.from("customs_declarations").select("*").eq("shipment_id", shipmentId).order("created_at", { ascending: false }),
    db.from("shipment_permits").select("*, shipment_documents(id, title)").eq("shipment_id", shipmentId).order("created_at"),
    db.from("shipment_clearance").select("*").eq("shipment_id", shipmentId).maybeSingle(),
    db.rpc("shipment_compliance", { p_company_id: companyId }).select("stage").eq("shipment_id", shipmentId).maybeSingle(),
    canManage ? db.from("shipment_documents").select("id, title").eq("shipment_id", shipmentId).order("created_at", { ascending: false }) : Promise.resolve({ data: [] as { id: string; title: string }[] }),
  ]);
  const declarations = declRes.data ?? [];
  const permits = permitRes.data ?? [];
  const clearance = clearanceRes.data;
  const c = (clearance ?? {}) as Record<string, string | null | undefined>;
  const stage = (overviewRes.data?.stage ?? "not_declared") as ComplianceStage;
  const docOptions = (docsRes.data ?? []).map((d) => ({ value: d.id, label: d.title }));
  const edit = canManage && !cancelled;

  return (
    <div className="space-y-5" data-testid="customs-panel">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Customs & release stage:</span>
        <StatusBadge tone={COMPLIANCE_STAGE_TONES[stage]} label={COMPLIANCE_STAGE_LABELS[stage]} />
        {!canManage && <span className="text-xs text-muted-foreground">Kept up to date by the documentation team.</span>}
        {cancelled && <span className="text-xs text-muted-foreground">This case is cancelled; records are read-only.</span>}
      </div>

      <Panel id="declarations-heading" title="Customs declarations (ICUMS)" icon={ShieldCheck} description="Declaration numbers, status and dates. Duty amounts are not recorded here.">
        {declarations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No declaration recorded yet.</p>
        ) : (
          <ul className="divide-y rounded-md border text-sm" aria-label="Customs declarations">
            {declarations.map((d) => {
              const label = d.declaration_number ?? "Draft declaration";
              const dates = [
                fmt(d.lodged_on) && `lodged ${fmt(d.lodged_on)}`,
                fmt(d.assessed_on) && `assessed ${fmt(d.assessed_on)}`,
                fmt(d.duty_paid_on) && `duty paid ${fmt(d.duty_paid_on)}`,
                fmt(d.released_on) && `released ${fmt(d.released_on)}`,
              ].filter(Boolean);
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="tabular font-medium">{label}</span>
                  <span className="text-muted-foreground">{labelOf(DECLARATION_TYPE_LABELS, d.declaration_type)}</span>
                  <StatusBadge tone={DECLARATION_STATUS_TONES[d.status as DeclarationStatus]} label={labelOf(DECLARATION_STATUS_LABELS, d.status)} />
                  {dates.length > 0 && <span className="text-xs text-muted-foreground">{dates.join(" · ")}</span>}
                  {d.duty_receipt_reference && <span className="text-xs text-muted-foreground">Receipt {d.duty_receipt_reference}</span>}
                  {edit && (
                    <span className="ml-auto">
                      <RemoveRecordButton kind="declaration" id={d.id} shipmentId={shipmentId} label={label} />
                    </span>
                  )}
                  {d.status === "query" && d.query_details && <p className="basis-full text-xs text-danger">Query: {d.query_details}</p>}
                  {d.notes && <p className="basis-full text-xs text-muted-foreground">{d.notes}</p>}
                  {edit && (
                    <EditDeclarationToggle
                          key={d.updated_at}
                          label={`Edit ${label}`}
                          shipmentId={shipmentId}
                          direction={direction}
                          initial={{
                            id: d.id,
                            declarationType: d.declaration_type,
                            declarationNumber: s(d.declaration_number),
                            status: d.status,
                            lodgedOn: s(d.lodged_on),
                            assessedOn: s(d.assessed_on),
                            dutyPaidOn: s(d.duty_paid_on),
                            releasedOn: s(d.released_on),
                            dutyReceiptReference: s(d.duty_receipt_reference),
                            queryDetails: s(d.query_details),
                            notes: s(d.notes),
                          }}
                        />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {edit && (
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">Add a declaration</summary>
            <div className="mt-3">
              <DeclarationForm shipmentId={shipmentId} direction={direction} />
            </div>
          </details>
        )}
      </Panel>

      <Panel id="permits-heading" title="Permits & certificates" icon={FileBadge} description="FDA, GSA, EPA, phytosanitary, COCOBOD, import/export permits and exemptions this shipment needs.">
        {permits.length === 0 ? (
          <p className="text-sm text-muted-foreground">No permits recorded.</p>
        ) : (
          <ul className="divide-y rounded-md border text-sm" aria-label="Permits">
            {permits.map((p) => {
              const name = p.permit_type === "other" ? (p.description ?? "Other permit") : labelOf(PERMIT_TYPE_LABELS, p.permit_type);
              const doc = (p as unknown as { shipment_documents: { id: string; title: string } | null }).shipment_documents;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="font-medium">{name}</span>
                  <StatusBadge tone={PERMIT_STATUS_TONES[p.status as PermitStatus]} label={labelOf(PERMIT_STATUS_LABELS, p.status)} />
                  <span className="text-xs text-muted-foreground">
                    {[p.issuing_agency, p.permit_number && `No. ${p.permit_number}`, fmt(p.expires_on) && `expires ${fmt(p.expires_on)}`].filter(Boolean).join(" · ")}
                  </span>
                  {doc && (
                    <a href={`/api/documents/${doc.id}`} className="text-xs font-medium text-primary hover:underline">
                      View copy
                    </a>
                  )}
                  {edit && (
                    <span className="ml-auto">
                      <RemoveRecordButton kind="permit" id={p.id} shipmentId={shipmentId} label={name} />
                    </span>
                  )}
                  {p.notes && <p className="basis-full text-xs text-muted-foreground">{p.notes}</p>}
                  {edit && (
                    <EditPermitToggle
                          key={p.updated_at}
                          label={`Edit ${name}`}
                          shipmentId={shipmentId}
                          documents={docOptions}
                          initial={{
                            id: p.id,
                            permitType: p.permit_type,
                            description: s(p.description),
                            issuingAgency: s(p.issuing_agency),
                            permitNumber: s(p.permit_number),
                            status: p.status,
                            appliedOn: s(p.applied_on),
                            issuedOn: s(p.issued_on),
                            expiresOn: s(p.expires_on),
                            documentId: s(p.document_id),
                            notes: s(p.notes),
                          }}
                        />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {edit && (
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">Add a permit or certificate</summary>
            <div className="mt-3">
              <PermitForm shipmentId={shipmentId} documents={docOptions} />
            </div>
          </details>
        )}
      </Panel>

      <Panel id="release-heading" title="Port & release" icon={ClipboardCheck} description="Release dates from customs, the terminal and the shipping line. Dates only — charges are recorded under finance.">
        {edit ? (
          <ClearanceForm
            key={clearance?.updated_at ?? "new"}
            shipmentId={shipmentId}
            direction={direction}
            values={Object.fromEntries(
              [...CLEARANCE_FIELDS[direction].map(([k]) => k), "notes"].map((k) => [k, s(c[k])]),
            )}
          />
        ) : (
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {CLEARANCE_FIELDS[direction].map(([k, text]) => (
              <div key={k} className="space-y-0.5">
                <dt className="text-xs font-medium text-muted-foreground">{text}</dt>
                <dd className="text-sm">{fmt(c[k] ?? null) ?? <span className="text-muted-foreground">—</span>}</dd>
              </div>
            ))}
          </dl>
        )}
      </Panel>
    </div>
  );
}
