"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton, TextField } from "@/components/forms/form-controls";
import { idleState } from "@/lib/forms";

import { changePasswordAction, updateProfileAction } from "../actions";

export function ProfileForm({
  email,
  fullName,
  phone,
}: {
  email: string;
  fullName: string;
  phone: string | null;
}) {
  const [state, action] = useActionState(updateProfileAction, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <TextField name="email" label="Email" value={email} readOnly disabled hint="Contact an administrator to change your email address." />
      <TextField name="fullName" label="Full name" defaultValue={fullName} required autoComplete="name" error={state.fieldErrors?.fullName} />
      <TextField name="phone" label="Phone" defaultValue={phone ?? ""} type="tel" autoComplete="tel" error={state.fieldErrors?.phone} />
      <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePasswordAction, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <TextField name="currentPassword" label="Current password" type="password" autoComplete="current-password" required error={state.fieldErrors?.currentPassword} />
      <TextField
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 10 characters with upper-case, lower-case and a number."
        error={state.fieldErrors?.password}
      />
      <TextField name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" required error={state.fieldErrors?.confirmPassword} />
      <SubmitButton variant="outline" pendingLabel="Updating…">
        Change password
      </SubmitButton>
    </form>
  );
}
