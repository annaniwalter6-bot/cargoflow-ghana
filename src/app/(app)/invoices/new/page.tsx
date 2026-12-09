import type { Metadata } from "next";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { NewInvoiceForm } from "@/features/invoices/components/invoice-forms";
import { shipmentOptions, taxCodeOptions } from "@/features/invoices/queries";
import { clientOptions } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "New invoice" };

type Props = { searchParams: Promise<{ client?: string; shipment?: string }> };

export default async function NewInvoicePage({ searchParams }: Props) {
  const guard = await checkPermission("invoices.draft");
  if (!guard.allowed) return <AccessDenied title="New invoice" />;
  const { ctx } = guard;
  const { client, shipment } = await searchParams;

  const db = await createClient();
  const [clients, shipments, taxCodes] = await Promise.all([
    clientOptions(db, ctx.company.id),
    shipmentOptions(db, ctx.company.id),
    taxCodeOptions(db, ctx.company.id),
  ]);
  // Preselect from ?shipment= (e.g. a link from a shipment) or ?client=.
  const linked = shipments.find((s) => s.value === shipment);
  const clientId = linked?.clientId ?? (clients.some((c) => c.value === client) ? client : undefined);
  const standard = taxCodes.find((t) => t.label.endsWith("(STD)"));

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Invoices"
        title="New invoice"
        description="Saved as a draft. The invoice number is assigned only when an approved invoice is issued."
      />
      {clients.length === 0 ? (
        <p role="alert" className="rounded-md border border-warning/20 bg-warning-soft px-3 py-2 text-sm text-warning">
          There are no active clients yet. Add a client before creating an invoice.
        </p>
      ) : (
        <Card className="shadow-surface">
          <CardContent>
            <NewInvoiceForm
              clients={clients}
              shipments={shipments}
              taxCodes={taxCodes}
              defaultTaxCodeId={standard?.value ?? ""}
              defaults={{ clientId, shipmentId: linked?.value }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
