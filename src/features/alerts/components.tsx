"use client";

import { ActionForm } from "@/components/forms/action-form";

import { setEmailAlertsAction } from "./actions";

/** "Email me alerts" switch on My profile. */
export function EmailAlertsForm({ enabled }: { enabled: boolean }) {
  return (
    <ActionForm action={setEmailAlertsAction} submitLabel="Save" pendingLabel="Saving…" ariaLabel="Email alerts" submitClassName="h-8">
      {() => (
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" name="emailAlerts" defaultChecked={enabled} className="mt-0.5 size-4 accent-primary" />
          <span>
            <span className="font-medium">Email me alerts</span>
            <span className="block text-xs text-muted-foreground">
              New booking requests and containers recorded at the depot (for the people who handle them), and a short morning summary of
              containers near or past free time and invoices due.
            </span>
          </span>
        </label>
      )}
    </ActionForm>
  );
}
