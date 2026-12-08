import type { Metadata } from "next";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { CreateClientForm } from "@/features/clients/components/create-client-form";
import { checkPermission } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "New client" };

export default async function NewClientPage() {
  const guard = await checkPermission("clients.create");
  if (!guard.allowed) return <AccessDenied title="New client" />;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader eyebrow="Clients" title="New client" description="Record an importer or exporter your company works for." />
      <Card className="shadow-surface">
        <CardContent>
          <CreateClientForm />
        </CardContent>
      </Card>
    </div>
  );
}
