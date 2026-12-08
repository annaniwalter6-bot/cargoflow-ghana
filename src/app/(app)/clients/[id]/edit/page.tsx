import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ClientForm } from "@/features/clients/components/create-client-form";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit client" };

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const guard = await checkPermission("clients.update");
  if (!guard.allowed) return <AccessDenied title="Edit client" />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const { data: c } = await db.from("clients").select("*").eq("id", id).eq("company_id", guard.ctx.company.id).maybeSingle();
  if (!c) notFound();
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader eyebrow="Clients" title={`Edit ${c.name}`} />
      <Card className="shadow-surface">
        <CardContent>
          <ClientForm
            clientId={c.id}
            defaults={{
              name: c.name,
              clientCode: c.client_code ?? "",
              clientType: c.client_type,
              clientKind: c.client_kind,
              tin: c.tin ?? "",
              email: c.email ?? "",
              phone: c.phone ?? "",
              address: c.address ?? "",
              notes: c.notes ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
