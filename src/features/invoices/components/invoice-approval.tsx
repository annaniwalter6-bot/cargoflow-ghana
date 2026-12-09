import type { ReactNode } from "react";
import { Check, Circle, History, ShieldCheck } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type { HistoryEvent } from "../history";
import type { InvoiceRecord } from "../queries";
import { ApproveForm, IssueForm, RejectForm, SubmitForApprovalForm } from "./invoice-workflow";

const dtFmt = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Accra",
});
export const formatTimestamp = (iso: string | null | undefined) => (iso ? `${dtFmt.format(new Date(iso))} GMT` : null);

const STEPS = [
  { key: "draft", label: "Drafted" },
  { key: "pending_approval", label: "Submitted" },
  { key: "approved", label: "Approved" },
  { key: "issued", label: "Issued" },
] as const;
const RANK: Record<string, number> = { draft: 0, pending_approval: 1, approved: 2, issued: 3, partially_paid: 3, paid: 3, voided: 3 };

/** Draft → Submitted → Approved → Issued, with who/when from the invoice row. */
export function WorkflowSteps({ invoice, names }: { invoice: InvoiceRecord; names: Map<string, string> }) {
  const rank = RANK[invoice.status] ?? 0;
  const who = (id: string | null) => (id ? names.get(id) : null);
  const meta: Record<(typeof STEPS)[number]["key"], string | null> = {
    draft: [who(invoice.drafted_by), formatTimestamp(invoice.created_at)].filter(Boolean).join(" · ") || null,
    pending_approval: formatTimestamp(invoice.submitted_at),
    approved: [who(invoice.approved_by), formatTimestamp(invoice.approved_at)].filter(Boolean).join(" · ") || null,
    issued: [who(invoice.issued_by), formatTimestamp(invoice.issued_at)].filter(Boolean).join(" · ") || null,
  };
  return (
    <ol className="grid gap-3 sm:grid-cols-4" aria-label="Approval progress" data-testid="workflow-steps">
      {STEPS.map((s, i) => {
        const done = i < rank || (i === rank && rank === 3);
        const current = i === rank && rank !== 3;
        return (
          <li
            key={s.key}
            className={cn("rounded-lg border px-3 py-2", done && "border-success/30 bg-success-soft/40", current && "border-primary/40 bg-primary/5")}
            aria-current={current ? "step" : undefined}
          >
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              {done ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Circle className="size-3 text-muted-foreground" aria-hidden="true" />}
              {s.label}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{done || current ? (meta[s.key] ?? (current ? "Current stage" : "")) : "—"}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function ApprovalActions({
  invoice,
  canDraft,
  canApprove,
  isDrafter,
  today,
}: {
  invoice: InvoiceRecord;
  canDraft: boolean;
  canApprove: boolean;
  isDrafter: boolean;
  today: string;
}) {
  const status = invoice.status;
  let body: ReactNode = null;

  if (status === "draft" && canDraft) {
    body = (
      <SubmitForApprovalForm
        invoiceId={invoice.id}
        blockedReason={Number(invoice.total) > 0 ? null : "Add at least one line with a positive amount before submitting."}
      />
    );
  } else if (status === "pending_approval" && canApprove && !isDrafter) {
    body = (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <ApproveForm invoiceId={invoice.id} />
        <div className="sm:flex-1">
          <RejectForm invoiceId={invoice.id} />
        </div>
      </div>
    );
  } else if (status === "approved" && canApprove && !isDrafter) {
    body = (
      <div className="space-y-4">
        <IssueForm invoiceId={invoice.id} currency={invoice.currency} today={today} />
        <div className="border-t pt-3">
          <p className="mb-2 text-xs text-muted-foreground">Found a problem before issuing? Send it back to the drafter.</p>
          <RejectForm invoiceId={invoice.id} />
        </div>
      </div>
    );
  } else if ((status === "pending_approval" || status === "approved") && canApprove && isDrafter) {
    body = (
      <p className="text-sm text-muted-foreground" data-testid="separation-of-duties">
        You drafted this invoice, so another approver must {status === "approved" ? "issue" : "approve"} it.
      </p>
    );
  } else if (status === "pending_approval") {
    body = <p className="text-sm text-muted-foreground">Waiting for an approver to review this invoice.</p>;
  } else if (status === "approved") {
    body = <p className="text-sm text-muted-foreground">Approved and waiting to be issued by an approver.</p>;
  }

  if (!body) return null;
  return (
    <Card className="shadow-surface" data-testid="approval-actions">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
          {status === "draft" ? "Submit for approval" : status === "approved" ? "Issue" : "Approval"}
        </CardTitle>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}

export function ApprovalHistory({ events, names }: { events: HistoryEvent[] | null; names: Map<string, string> }) {
  return (
    <Card className="shadow-surface">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <History className="size-4 text-primary" aria-hidden="true" />
          Approval history
        </CardTitle>
        <CardDescription>From the audit log; entries cannot be changed or deleted.</CardDescription>
      </CardHeader>
      <CardContent>
        {events === null ? (
          <p className="text-sm text-muted-foreground">The approval history could not be loaded.</p>
        ) : events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No history recorded yet.</p>
        ) : (
          <ol className="relative space-y-4 border-l pl-5" data-testid="approval-history">
            {events.map((e, i) => (
              <li key={`${e.at}-${i}`} className="relative" data-testid="history-event" data-kind={e.kind}>
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1 -left-[1.6rem] size-2.5 rounded-full border-2 border-card",
                    e.kind === "sent_back" || e.kind === "voided" ? "bg-danger" : e.kind === "issued" || e.kind === "approved" ? "bg-success" : "bg-primary",
                  )}
                />
                <p className="text-sm font-medium">
                  {e.label}
                  {e.kind === "issued" && e.detail ? <span className="tabular font-normal text-muted-foreground"> as {e.detail}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  <time dateTime={e.at}>{formatTimestamp(e.at)}</time>
                  {e.actorId ? ` · ${names.get(e.actorId) ?? "Unknown user"}` : " · System"}
                </p>
                {e.kind === "sent_back" && e.detail && <p className="mt-1 rounded-md bg-muted/50 px-2 py-1 text-xs">Reason: {e.detail}</p>}
                {e.kind === "status" && e.detail && <p className="mt-1 text-xs text-muted-foreground">{e.detail}</p>}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
