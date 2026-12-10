"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import { Check, Copy, Loader2 } from "lucide-react";

import { FormMessage, SelectField, SubmitButton, TextareaField, TextField } from "@/components/forms/form-controls";
import { Button } from "@/components/ui/button";
import { idleState, type ActionState } from "@/lib/forms";

import {
  acceptInvitationAction,
  changeMemberRoleAction,
  createCompanyAction,
  inviteClientAction,
  inviteStaffAction,
  resendInvitationAction,
  revokeInvitationAction,
  setCompanyStatusAction,
  setMemberStatusAction,
  setPortalUserStatusAction,
  signupAction,
} from "../actions";
import { STAFF_ROLES, type InviteState } from "../schemas";

// ---------------------------------------------------------------------------
// Sign-up
// ---------------------------------------------------------------------------
export function SignupForm({ next, email }: { next?: string; email?: string }) {
  const [state, action] = useActionState(signupAction, idleState);
  const v = state.values ?? {};
  if (state.status === "success") {
    return (
      <div className="space-y-4">
        <FormMessage state={state} />
        <p className="text-center text-sm">
          <Link href="/login" className="font-medium text-primary hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormMessage state={state} />
      <TextField name="fullName" label="Your full name" autoComplete="name" required autoFocus defaultValue={v.fullName} error={state.fieldErrors?.fullName} />
      <TextField
        name="email"
        label="Work email"
        type="email"
        autoComplete="email"
        required
        defaultValue={v.email ?? email}
        error={state.fieldErrors?.email}
      />
      <TextField
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 10 characters with upper-case, lower-case and a number."
        error={state.fieldErrors?.password}
      />
      <TextField name="confirmPassword" label="Confirm password" type="password" autoComplete="new-password" required error={state.fieldErrors?.confirmPassword} />
      <SubmitButton glow className="w-full" pendingLabel="Creating account…">
        Create account
      </SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Company set-up
// ---------------------------------------------------------------------------
export function CompanyForm() {
  const [state, action] = useActionState(createCompanyAction, idleState);
  const v = state.values ?? {};
  const err = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <TextField name="name" label="Company name" required autoFocus defaultValue={v.name} error={err.name} />
      <TextField name="phone" label="Phone" type="tel" autoComplete="tel" defaultValue={v.phone} error={err.phone} />
      <TextareaField name="address" label="Address" rows={2} defaultValue={v.address} error={err.address} />
      <TextField name="tin" label="TIN" hint="Ghana Revenue Authority taxpayer number, if you have it." defaultValue={v.tin} error={err.tin} />
      <SubmitButton glow className="w-full" pendingLabel="Submitting…">
        Submit for approval
      </SubmitButton>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Accept an invitation
// ---------------------------------------------------------------------------
export function AcceptInvitationForm({ token, label }: { token: string; label: string }) {
  const [state, action] = useActionState(acceptInvitationAction, idleState);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <SubmitButton glow className="w-full" pendingLabel="Joining…">
        {label}
      </SubmitButton>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Create an invitation link (staff or client portal)
// ---------------------------------------------------------------------------
function CopyLink({ link, emailed }: { link: string; emailed?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5 rounded-md border border-primary/20 bg-primary/5 p-3">
      <p className="text-xs font-medium text-muted-foreground">Invitation link</p>
      <div className="flex gap-2">
        <input
          readOnly
          value={link}
          aria-label="Invitation link"
          onFocus={(e) => e.currentTarget.select()}
          className="h-9 min-w-0 flex-1 rounded-md border bg-card px-2.5 font-mono text-xs"
        />
        <Button
          type="button"
          variant="outline"
          className="h-9"
          onClick={() => {
            void navigator.clipboard?.writeText(link).then(() => setCopied(true));
          }}
        >
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {emailed ? "Already emailed. Copy it only if you also want to send it by WhatsApp." : "Share it by WhatsApp or email. The link is shown only now."}
      </p>
    </div>
  );
}

const ROLE_OPTIONS = [{ value: "", label: "Choose a role" }, ...STAFF_ROLES.map((r) => ({ value: r.key, label: r.name }))];

export function InviteStaffForm({ emailEnabled = false }: { emailEnabled?: boolean }) {
  const [state, action] = useActionState<InviteState, FormData>(inviteStaffAction, idleState);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  return (
    <div className="space-y-3">
      <FormMessage state={state} />
      {state.status === "success" && state.link && <CopyLink link={state.link} emailed={state.emailed} />}
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end" noValidate>
        <TextField name="email" label="Email" type="email" required defaultValue={v.email} error={state.fieldErrors?.email} />
        <SelectField name="role" label="Role" required options={ROLE_OPTIONS} defaultValue={v.role ?? ""} error={state.fieldErrors?.role} />
        <SubmitButton pendingLabel={emailEnabled ? "Sending…" : "Creating link…"}>{emailEnabled ? "Send invitation" : "Create invitation link"}</SubmitButton>
      </form>
    </div>
  );
}

export function InviteClientForm({ clientId, suggestedEmails }: { clientId: string; suggestedEmails: string[] }) {
  const [state, action] = useActionState<InviteState, FormData>(inviteClientAction, idleState);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  return (
    <div className="space-y-3">
      <FormMessage state={state} />
      {state.status === "success" && state.link && <CopyLink link={state.link} emailed={state.emailed} />}
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" noValidate>
        <input type="hidden" name="clientId" value={clientId} />
        <TextField
          name="email"
          id="portal-email"
          label="Email for portal access"
          type="email"
          required
          list="portal-email-suggestions"
          defaultValue={v.email}
          error={state.fieldErrors?.email}
        />
        <datalist id="portal-email-suggestions">
          {suggestedEmails.map((e) => (
            <option key={e} value={e} />
          ))}
        </datalist>
        <SubmitButton pendingLabel="Creating link…">Invite to portal</SubmitButton>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small row actions (role change, suspend, revoke, approve…)
// Submitted via onSubmit + startTransition (React 19 would otherwise reset the
// form to its first-render values after an action).
// ---------------------------------------------------------------------------
function RowActionForm({
  action,
  hidden,
  children,
  className,
}: {
  action: (formData: FormData) => Promise<ActionState>;
  hidden: Record<string, string>;
  children: (pending: boolean) => ReactNode;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(idleState);
  return (
    <form
      className={className ?? "flex flex-wrap items-center gap-2"}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        if (submitter?.name) fd.set(submitter.name, submitter.value);
        startTransition(async () => setState(await action(fd)));
      }}
    >
      {Object.entries(hidden).map(([k, val]) => (
        <input key={k} type="hidden" name={k} value={val} />
      ))}
      {children(pending)}
      {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Saving" />}
      {state.status === "error" && state.message && (
        <span role="alert" className="basis-full text-xs text-danger">
          {state.message}
        </span>
      )}
      {state.status === "success" && state.message && (
        <span role="status" className="basis-full text-xs text-success">
          {state.message}
        </span>
      )}
    </form>
  );
}

export function MemberControls({ memberId, memberName, roleKey, status }: { memberId: string; memberName: string; roleKey: string; status: string }) {
  const [role, setRole] = useState(roleKey);
  const active = status === "active";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RowActionForm action={changeMemberRoleAction} hidden={{ memberId }}>
        {(pending) => (
          <>
            <select
              name="role"
              aria-label={`Role of ${memberName}`}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              disabled={pending}
              className="h-8 rounded-md border border-input bg-card px-2 text-sm"
            >
              {STAFF_ROLES.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </select>
            {role !== roleKey && (
              <Button type="submit" variant="outline" className="h-8" disabled={pending}>
                Save role
              </Button>
            )}
          </>
        )}
      </RowActionForm>
      <RowActionForm action={setMemberStatusAction} hidden={{ memberId, status: active ? "suspended" : "active" }}>
        {(pending) => (
          <Button type="submit" variant="ghost" className="h-8 text-xs" disabled={pending} aria-label={`${active ? "Suspend" : "Restore access for"} ${memberName}`}>
            {active ? "Suspend" : "Restore access"}
          </Button>
        )}
      </RowActionForm>
    </div>
  );
}

/** Emails a fresh link for a pending invitation (shown only when email is set up). */
export function ResendInvitationButton({ invitationId, email }: { invitationId: string; email: string }) {
  return (
    <RowActionForm action={resendInvitationAction} hidden={{ invitationId }}>
      {(pending) => (
        <Button type="submit" variant="ghost" className="h-7 px-2 text-xs" disabled={pending} aria-label={`Send the invitation to ${email} again`}>
          Send again
        </Button>
      )}
    </RowActionForm>
  );
}

export function RevokeInvitationButton({ invitationId, clientId }: { invitationId: string; clientId?: string }) {
  return (
    <RowActionForm action={revokeInvitationAction} hidden={clientId ? { invitationId, clientId } : { invitationId }}>
      {(pending) => (
        <Button type="submit" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" disabled={pending}>
          Withdraw
        </Button>
      )}
    </RowActionForm>
  );
}

export function PortalUserControls({ clientId, portalUserId, status }: { clientId: string; portalUserId: string; status: string }) {
  const active = status === "active";
  return (
    <RowActionForm action={setPortalUserStatusAction} hidden={{ clientId, portalUserId, status: active ? "suspended" : "active" }}>
      {(pending) => (
        <Button type="submit" variant="ghost" className="h-7 px-2 text-xs" disabled={pending}>
          {active ? "Suspend" : "Restore access"}
        </Button>
      )}
    </RowActionForm>
  );
}

export function CompanyStatusControls({ companyId, companyName, status }: { companyId: string; companyName: string; status: string }) {
  const [suspending, setSuspending] = useState(false);
  if (status !== "active") {
    return (
      <RowActionForm action={setCompanyStatusAction} hidden={{ companyId, status: "active" }}>
        {(pending) => (
          <Button type="submit" className="h-8" disabled={pending} aria-label={`${status === "pending" ? "Approve" : "Reactivate"} ${companyName}`}>
            {status === "pending" ? "Approve" : "Reactivate"}
          </Button>
        )}
      </RowActionForm>
    );
  }
  if (!suspending) {
    return (
      <Button type="button" variant="ghost" className="h-8 text-xs" onClick={() => setSuspending(true)} aria-label={`Suspend ${companyName}`}>
        Suspend
      </Button>
    );
  }
  return (
    <RowActionForm action={setCompanyStatusAction} hidden={{ companyId, status: "suspended" }}>
      {(pending) => (
        <>
          <input
            name="reason"
            aria-label="Reason for suspending"
            placeholder="Reason"
            required
            minLength={3}
            maxLength={500}
            className="h-8 w-44 rounded-md border border-input bg-card px-2 text-sm"
          />
          <Button type="submit" variant="destructive" className="h-8" disabled={pending}>
            Confirm suspend
          </Button>
          <Button type="button" variant="ghost" className="h-8" onClick={() => setSuspending(false)}>
            Cancel
          </Button>
        </>
      )}
    </RowActionForm>
  );
}
