import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KeyRound, Landmark, Pencil, Plus, Ship, Users } from "lucide-react";

import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InviteClientForm, PortalUserControls, ResendInvitationButton, RevokeInvitationButton } from "@/features/accounts/components/account-forms";
import { deleteContactAction, setClientStatusAction } from "@/features/clients/actions";
import { ContactForm, CreditTermsForm, EditContactToggle } from "@/features/clients/components/client-detail-forms";
import { CLIENT_KIND_LABELS, CLIENT_TYPE_LABELS, type ClientKind, type ClientType } from "@/features/clients/schemas";
import {
  DIRECTION_LABELS,
  SHIPMENT_STATUS_LABELS,
  SHIPMENT_STATUS_TONES,
  type Direction,
  type ShipmentStatus,
} from "@/features/shipments/constants";
import { checkPermission } from "@/lib/auth/guards";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { isEmailConfigured } from "@/lib/email/resend";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Client" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> };

type PortalAccount = { portal_user_id: string; email: string; full_name: string; status: string; created_at: string };
type PortalInvite = { id: string; email: string; expires_at: string };

const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

export default async function ClientDetailPage({ params, searchParams }: Props) {
  const guard = await checkPermission("clients.view");
  if (!guard.allowed) return <AccessDenied title="Client" />;
  const { ctx } = guard;
  const { id } = await params;
  const { saved } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const canEdit = hasPermission(ctx.permissions, "clients.update");
  // Credit terms are financial information: finance roles only (RLS enforces the same).
  const canSeeCredit = hasPermission(ctx.permissions, "finance.view");
  const canEditCredit = hasPermission(ctx.permissions, "finance.manage");
  const canSeeShipments = hasPermission(ctx.permissions, "shipments.view");
  const canManagePortal = hasPermission(ctx.permissions, "clients.portal_manage");
  const emailEnabled = isEmailConfigured();
  const canBook = hasAnyPermission(ctx.permissions, ["shipments.manage_import", "shipments.manage_export"]);

  const db = await createClient();
  const { data: c } = await db.from("clients").select("*").eq("id", id).eq("company_id", ctx.company.id).maybeSingle();
  if (!c) notFound();

  const [contactsRes, creditRes, shipmentsRes, portalRes, portalInvitesRes] = await Promise.all([
    db.from("client_contacts").select("id, full_name, job_title, email, phone, is_primary").eq("client_id", id).order("is_primary", { ascending: false }).order("full_name"),
    canSeeCredit ? db.from("client_credit_terms").select("payment_terms_days, credit_limit, currency, notes, updated_at").eq("client_id", id).maybeSingle() : Promise.resolve({ data: null }),
    canSeeShipments
      ? db.from("shipments").select("id, reference, direction, status, commodity, eta, created_at", { count: "exact" }).eq("client_id", id).order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [], count: 0 }),
    canManagePortal ? db.rpc("client_portal_accounts", { p_client_id: id }) : Promise.resolve({ data: [] as PortalAccount[] }),
    canManagePortal
      ? db
          .from("company_invitations")
          .select("id, email, expires_at")
          .eq("client_id", id)
          .eq("kind", "client")
          .is("accepted_at", null)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as PortalInvite[] }),
  ]);
  const portalAccounts = portalRes.data ?? [];
  const portalInvites = portalInvitesRes.data ?? [];
  const contacts = contactsRes.data ?? [];
  const credit = creditRes.data;
  const shipments = shipmentsRes.data ?? [];
  const active = c.status === "active";

  return (
    <div className="space-y-6">
      {saved && (
        <p role="status" className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
          Client saved.
        </p>
      )}
      <PageHeader
        eyebrow={`Client · ${CLIENT_KIND_LABELS[c.client_kind as ClientKind] ?? c.client_kind}`}
        title={c.name}
        description={`${CLIENT_TYPE_LABELS[c.client_type as ClientType] ?? c.client_type}${c.client_code ? ` · ${c.client_code}` : ""}`}
        actions={
          <>
            <StatusBadge tone={active ? "success" : "neutral"} label={active ? "Active" : "Inactive"} />
            {canEdit && (
              <>
                <Button asChild variant="outline" className="h-8">
                  <Link href={`/clients/${id}/edit`}>
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit
                  </Link>
                </Button>
                <form action={setClientStatusAction}>
                  <input type="hidden" name="clientId" value={id} />
                  <input type="hidden" name="status" value={active ? "inactive" : "active"} />
                  <Button type="submit" variant="ghost" className="h-8">
                    {active ? "Deactivate" : "Reactivate"}
                  </Button>
                </form>
              </>
            )}
          </>
        }
      />

      <Card className="shadow-surface">
        <CardContent className="pt-6">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Detail label="Email" value={c.email} />
            <Detail label="Phone" value={c.phone} />
            <Detail label="TIN" value={c.tin} />
            <Detail label="Address" value={c.address} />
          </dl>
          {c.notes && <p className="mt-4 whitespace-pre-wrap text-sm text-muted-foreground">{c.notes}</p>}
        </CardContent>
      </Card>

      <Card className="shadow-surface">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="text-sm">Contacts</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No contacts recorded.</p>
          ) : (
            <ul className="divide-y rounded-md border text-sm" aria-label="Contacts">
              {contacts.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="font-medium">{k.full_name}</span>
                  {k.is_primary && <StatusBadge tone="info" label="Primary" dot={false} />}
                  <span className="text-muted-foreground">{[k.job_title, k.email, k.phone].filter(Boolean).join(" · ")}</span>
                  {canEdit && (
                    <span className="ml-auto flex items-center gap-1">
                      <EditContactToggle
                        clientId={id}
                        contact={{ id: k.id, fullName: k.full_name, jobTitle: k.job_title ?? "", email: k.email ?? "", phone: k.phone ?? "", isPrimary: k.is_primary }}
                      />
                      <form action={deleteContactAction}>
                        <input type="hidden" name="clientId" value={id} />
                        <input type="hidden" name="contactId" value={k.id} />
                        <Button type="submit" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" aria-label={`Remove ${k.full_name}`}>
                          Remove
                        </Button>
                      </form>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && <ContactForm clientId={id} />}
        </CardContent>
      </Card>

      {canManagePortal && (
        <Card className="shadow-surface" data-testid="portal-access">
          <CardHeader>
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-sm">Client portal access</CardTitle>
            </div>
            <CardDescription>
              People at this client who can sign in to see their shipments and invoices and send booking requests.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {portalAccounts.length === 0 && portalInvites.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one at this client has portal access yet.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm" aria-label="Portal accounts">
                {portalAccounts.map((a) => (
                  <li key={a.portal_user_id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="font-medium">{a.full_name || a.email}</span>
                    <span className="text-muted-foreground">{a.email}</span>
                    <StatusBadge tone={a.status === "active" ? "success" : "warning"} label={a.status === "active" ? "Active" : "Suspended"} />
                    <span className="ml-auto">
                      <PortalUserControls clientId={id} portalUserId={a.portal_user_id} status={a.status} />
                    </span>
                  </li>
                ))}
                {portalInvites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="font-medium">{i.email}</span>
                    <StatusBadge tone="neutral" label="Invited" />
                    <span className="text-muted-foreground">expires {dFmt.format(new Date(i.expires_at))}</span>
                    <span className="ml-auto">
                      <span className="flex items-center gap-1">
                        {emailEnabled && <ResendInvitationButton invitationId={i.id} email={i.email} />}
                        <RevokeInvitationButton invitationId={i.id} clientId={id} />
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {active && (
              <InviteClientForm clientId={id} suggestedEmails={contacts.map((k) => k.email).filter((e): e is string => Boolean(e))} />
            )}
          </CardContent>
        </Card>
      )}

      {canSeeCredit && (
        <Card className="shadow-surface" data-testid="credit-terms">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Landmark className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-sm">Credit terms</CardTitle>
            </div>
            <CardDescription>Financial information — visible to finance staff only.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {credit ? (
              <p className="text-sm">
                {credit.payment_terms_days} days · limit {credit.credit_limit !== null ? `${credit.currency} ${Number(credit.credit_limit).toLocaleString("en-GH", { minimumFractionDigits: 2 })}` : "none set"}
                {credit.notes ? ` · ${credit.notes}` : ""}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">No credit terms set (cash / payment before release).</p>
            )}
            {canEditCredit && (
              <CreditTermsForm
                clientId={id}
                defaults={credit ? { paymentTermsDays: String(credit.payment_terms_days), creditLimit: credit.credit_limit === null ? "" : String(credit.credit_limit), currency: credit.currency, notes: credit.notes ?? "" } : {}}
              />
            )}
          </CardContent>
        </Card>
      )}

      {canSeeShipments && (
        <Card className="shadow-surface">
          <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
            <div className="flex items-center gap-2">
              <Ship className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-sm">Shipment history</CardTitle>
              <span className="text-xs text-muted-foreground">({shipmentsRes.count ?? shipments.length})</span>
            </div>
            <div className="flex gap-2">
              {(shipmentsRes.count ?? 0) > shipments.length && (
                <Button asChild variant="ghost" className="h-8">
                  <Link href={`/shipments?client=${id}`}>View all</Link>
                </Button>
              )}
              {canBook && active && (
                <Button asChild variant="outline" className="h-8">
                  <Link href={`/shipments/new?client=${id}`}>
                    <Plus className="size-3.5" aria-hidden="true" />
                    New booking
                  </Link>
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {shipments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No shipments for this client yet.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm" aria-label="Shipment history">
                {shipments.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <Link href={`/shipments/${s.id}`} className="tabular font-medium text-primary hover:underline">
                      {s.reference}
                    </Link>
                    <span className="text-muted-foreground">
                      {DIRECTION_LABELS[s.direction as Direction]} · {s.commodity}
                      {s.eta ? ` · ETA ${dFmt.format(new Date(`${s.eta}T00:00:00Z`))}` : ""}
                    </span>
                    <StatusBadge tone={SHIPMENT_STATUS_TONES[s.status as ShipmentStatus]} label={SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus]} className="ml-auto" />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
