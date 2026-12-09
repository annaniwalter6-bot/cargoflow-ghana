import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Stamp } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTimestamp } from "@/features/invoices/components/invoice-approval";
import { currencyOf, money } from "@/features/invoices/components/invoice-document";
import { invoiceDisplayNumber } from "@/features/invoices/constants";
import { approvalQueue, type QueueRow } from "@/features/invoices/queries";
import { profileNames } from "@/features/shipments/queries";
import { checkPermission } from "@/lib/auth/guards";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoice approvals" };

function columns(names: Map<string, string>, userId: string, stage: "pending" | "approved"): DataTableColumn<QueueRow>[] {
  return [
    {
      key: "invoice",
      header: "Invoice",
      cell: (i) => (
        <Link href={`/invoices/${i.id}`} className="tabular font-medium whitespace-nowrap text-primary hover:underline">
          {invoiceDisplayNumber(i)}
        </Link>
      ),
    },
    { key: "client", header: "Client", className: "max-w-56 truncate", cell: (i) => i.clients?.name ?? "—" },
    {
      key: "shipment",
      header: "Shipment",
      headerClassName: "hidden md:table-cell",
      className: "tabular hidden whitespace-nowrap md:table-cell",
      cell: (i) => i.shipments?.reference ?? <span className="text-muted-foreground">—</span>,
    },
    { key: "total", header: "Total", align: "right", className: "tabular whitespace-nowrap", cell: (i) => money(i.total, currencyOf(i.currency)) },
    {
      key: "drafted_by",
      header: "Drafted by",
      headerClassName: "hidden lg:table-cell",
      className: "hidden lg:table-cell",
      cell: (i) => (
        <>
          {i.drafted_by ? (names.get(i.drafted_by) ?? "—") : "—"}
          {i.drafted_by === userId && <span className="block text-xs text-muted-foreground">You drafted this</span>}
        </>
      ),
    },
    {
      key: "when",
      header: stage === "pending" ? "Submitted" : "Approved",
      headerClassName: "hidden sm:table-cell",
      className: "tabular hidden whitespace-nowrap text-muted-foreground sm:table-cell",
      cell: (i) => (stage === "pending" ? formatTimestamp(i.submitted_at) : formatTimestamp(i.approved_at)) ?? "—",
    },
  ];
}

/** Approval queue: invoices pending approval and approved invoices waiting to be issued. */
export default async function InvoiceApprovalsPage() {
  const guard = await checkPermission("invoices.view");
  if (!guard.allowed) return <AccessDenied title="Invoice approvals" />;
  const { ctx } = guard;
  const canApprove = hasPermission(ctx.permissions, "invoices.approve");
  const db = await createClient();
  const queue = await approvalQueue(db, ctx.company.id);
  const names = await profileNames(db, [...queue.pending, ...queue.approved].map((r) => r.drafted_by));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Invoices"
        title="Approvals"
        description={
          canApprove
            ? "Review submitted invoices, approve or reject them, and issue approved invoices. You cannot approve or issue invoices you drafted."
            : "Invoices waiting for an approver. Only the Managing Director or an Administrator can approve and issue."
        }
        actions={
          <Button asChild variant="outline" className="h-9">
            <Link href="/invoices">All invoices</Link>
          </Button>
        }
      />
      {queue.error ? (
        <p role="alert" className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          The approval queue could not be loaded. Please try again.
        </p>
      ) : (
        <>
          <Card className="shadow-surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ClipboardCheck className="size-4 text-primary" aria-hidden="true" />
                Awaiting approval <span className="tabular text-muted-foreground">({queue.pending.length})</span>
              </CardTitle>
              <CardDescription>Oldest submissions first.</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                caption="Invoices awaiting approval"
                columns={columns(names, ctx.userId, "pending")}
                rows={queue.pending}
                getRowKey={(r) => r.id}
                empty={<EmptyState icon={ClipboardCheck} title="Nothing to approve" description="Submitted invoices will appear here." />}
              />
            </CardContent>
          </Card>
          <Card className="shadow-surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Stamp className="size-4 text-primary" aria-hidden="true" />
                Approved, ready to issue <span className="tabular text-muted-foreground">({queue.approved.length})</span>
              </CardTitle>
              <CardDescription>Issuing assigns the invoice number and posts the invoice to the ledger.</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                caption="Approved invoices ready to issue"
                columns={columns(names, ctx.userId, "approved")}
                rows={queue.approved}
                getRowKey={(r) => r.id}
                empty={<EmptyState icon={Stamp} title="Nothing to issue" description="Approved invoices will appear here until they are issued." />}
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
