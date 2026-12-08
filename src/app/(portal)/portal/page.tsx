import type { Metadata } from "next";
import { Building2, Ship } from "lucide-react";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const CLIENT_TYPE_LABELS: Record<string, string> = {
  importer: "Importer",
  exporter: "Exporter",
  both: "Importer & exporter",
};

export default async function PortalHomePage() {
  const ctx = await requireClient();
  const supabase = await createClient();

  // RLS limits this to the client records linked to the signed-in portal user
  // (`app.portal_client_ids()`); the explicit filter is defence in depth.
  const { data: clients, error } = await supabase
    .from("clients")
    .select("id, client_code, name, client_type, status")
    .in("id", ctx.clientIds)
    .order("name", { ascending: true });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Client portal"
        title={`Welcome${ctx.profile.fullName ? `, ${ctx.profile.fullName}` : ""}`}
        description={`Your account with ${ctx.company.name}.`}
      />

      <section aria-labelledby="accounts-heading" className="space-y-3">
        <h2 id="accounts-heading" className="text-sm font-semibold">
          Your client account{(clients?.length ?? 0) === 1 ? "" : "s"}
        </h2>
        {error ? (
          <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
            Your account details could not be loaded. Please try again later.
          </p>
        ) : clients && clients.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {clients.map((client) => (
              <Card key={client.id} className="shadow-surface" data-testid="portal-client">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Building2 className="size-4 text-primary" aria-hidden="true" />
                      <CardTitle className="text-[0.9375rem]">{client.name}</CardTitle>
                    </div>
                    <StatusBadge
                      tone={client.status === "active" ? "success" : "neutral"}
                      label={client.status === "active" ? "Active" : "Inactive"}
                    />
                  </div>
                  <CardDescription>
                    {CLIENT_TYPE_LABELS[client.client_type] ?? client.client_type}
                    {client.client_code ? (
                      <>
                        {" · "}
                        <span className="tabular">{client.client_code}</span>
                      </>
                    ) : null}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Building2}
            title="No client account is linked yet"
            description="Contact your freight forwarder if you expected to see your company here."
          />
        )}
      </section>

      <Card className="shadow-surface">
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <Ship className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="text-sm">Shipment tracking</CardTitle>
          </div>
          <CardDescription>Coming in a later release</CardDescription>
        </CardHeader>
        <CardContent className="text-sm leading-relaxed text-muted-foreground">
          Live status for your shipments and your issued invoices will appear here once those modules are
          delivered. Nothing on this page is sample data.
        </CardContent>
      </Card>
    </div>
  );
}
