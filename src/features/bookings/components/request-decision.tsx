"use client";

import { useActionState, useState } from "react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState } from "@/lib/forms";

import { acceptRequestAction, declineRequestAction } from "../actions";

type Option = { value: string; label: string };

/**
 * Accept (open the case) or decline a booking request. The booking number,
 * shipping line and owner can also be filled in later on the case itself.
 */
export function RequestDecision({
  requestId,
  shippingLines,
  staff,
  defaultAssignee,
}: {
  requestId: string;
  shippingLines: Option[];
  staff: Option[];
  defaultAssignee: string;
}) {
  const [mode, setMode] = useState<"accept" | "decline">("accept");
  const [acceptState, accept] = useActionState(acceptRequestAction, idleState);
  const [declineState, decline] = useActionState(declineRequestAction, idleState);
  const a = acceptState.values ?? {};
  const aErr = acceptState.fieldErrors ?? {};
  const dErr = declineState.fieldErrors ?? {};

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Decision" className="inline-flex rounded-md border bg-muted/40 p-0.5">
        {(["accept", "decline"] as const).map((m) => (
          <Button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            variant={mode === m ? "default" : "ghost"}
            className="h-8 px-4"
            onClick={() => setMode(m)}
          >
            {m === "accept" ? "Accept & open case" : "Decline"}
          </Button>
        ))}
      </div>

      {mode === "accept" ? (
        <form action={accept} className="space-y-4" key={`accept-${acceptState.status}`}>
          <input type="hidden" name="requestId" value={requestId} />
          <p className="text-sm text-muted-foreground">
            Book the space on the shipping line&apos;s portal first, then record it here. This opens the shipment case and
            the client sees it as confirmed.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              name="bookingReference"
              label="Shipping line booking no."
              defaultValue={a.bookingReference}
              error={aErr.bookingReference}
              hint="Optional — can be added later"
              maxLength={60}
            />
            <SelectField
              name="shippingLineId"
              label="Shipping line"
              options={[{ value: "", label: "Choose later" }, ...shippingLines]}
              defaultValue={a.shippingLineId ?? ""}
              error={aErr.shippingLineId}
            />
            <SelectField
              name="assignedTo"
              label="Case owner"
              options={staff}
              defaultValue={a.assignedTo || defaultAssignee}
              error={aErr.assignedTo}
            />
          </div>
          <FormMessage state={acceptState} />
          <SubmitButton pendingLabel="Opening case…">Accept & open case</SubmitButton>
        </form>
      ) : (
        <form action={decline} className="space-y-4" key={`decline-${declineState.status}`} noValidate>
          <input type="hidden" name="requestId" value={requestId} />
          <TextareaField
            name="reason"
            label="Reason (the client will see this)"
            required
            rows={3}
            maxLength={500}
            defaultValue={declineState.values?.reason}
            error={dErr.reason}
            placeholder="e.g. No vessel space before the requested date. Please call us to discuss alternatives."
          />
          <FormMessage state={declineState} />
          <SubmitButton variant="destructive" pendingLabel="Declining…">
            Decline request
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
