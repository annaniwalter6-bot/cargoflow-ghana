"use client";

import { useFormStatus } from "react-dom";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";

interface FieldShellProps {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

/** Label + control + hint + inline error, wired for accessibility. */
export function FieldShell({ id, label, error, hint, required, className, children }: FieldShellProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id} className="text-[0.8125rem] font-medium">
        {label}
        {required && <span className="ml-0.5 text-danger" aria-hidden="true">*</span>}
      </Label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

interface TextFieldProps extends Omit<ComponentProps<typeof Input>, "name"> {
  name: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  wrapperClassName?: string;
}

export function TextField({ name, id, label, error, hint, required, wrapperClassName, className, type, ...props }: TextFieldProps) {
  const fieldId = id ?? name;
  const isPassword = type === "password";
  const [showPassword, setShowPassword] = useState(false);
  const input = (
    <Input
      id={fieldId}
      name={name}
      type={isPassword && showPassword ? "text" : type}
      required={required}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
      className={cn("h-9", isPassword && "pr-10", className)}
      {...props}
    />
  );
  return (
    <FieldShell id={fieldId} label={label} error={error} hint={hint} required={required} className={wrapperClassName}>
      {isPassword ? (
        <div className="relative">
          {input}
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            aria-pressed={showPassword}
            aria-controls={fieldId}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          </button>
        </div>
      ) : (
        input
      )}
    </FieldShell>
  );
}

interface TextareaFieldProps extends Omit<ComponentProps<typeof Textarea>, "name"> {
  name: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  wrapperClassName?: string;
}

export function TextareaField({ name, id, label, error, hint, required, wrapperClassName, ...props }: TextareaFieldProps) {
  const fieldId = id ?? name;
  return (
    <FieldShell id={fieldId} label={label} error={error} hint={hint} required={required} className={wrapperClassName}>
      <Textarea
        id={fieldId}
        name={name}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
        {...props}
      />
    </FieldShell>
  );
}

interface NativeSelectProps extends Omit<ComponentProps<"select">, "name"> {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  error?: string;
  wrapperClassName?: string;
}

/** Native <select>: robust with server actions, keyboard and mobile friendly. */
export function SelectField({ name, id, label, options, error, required, wrapperClassName, className, ...props }: NativeSelectProps) {
  const fieldId = id ?? name;
  return (
    <FieldShell id={fieldId} label={label} error={error} required={required} className={wrapperClassName}>
      <select
        id={fieldId}
        name={name}
        required={required}
        aria-invalid={error ? true : undefined}
        className={cn(
          "h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 aria-invalid:border-danger",
          className,
        )}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

interface SubmitButtonProps extends Omit<ComponentProps<typeof Button>, "type"> {
  pendingLabel?: string;
  /** Main call to action on sign-in style pages: navy button with a soft rainbow glow. */
  glow?: boolean;
}

export function SubmitButton({ children, pendingLabel, className, glow, ...props }: SubmitButtonProps) {
  const { pending } = useFormStatus();
  const button = (
    <Button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      className={cn("h-9", glow && "h-10 bg-navy-900 text-white hover:bg-navy-800", className)}
      {...props}
    >
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {pending ? (pendingLabel ?? children) : children}
    </Button>
  );
  return glow ? <span className="rainbow-glow flex">{button}</span> : button;
}

/** Form-level feedback (success / error), announced to assistive tech. */
export function FormMessage({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return null;
  const isError = state.status === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "rounded-md border px-3 py-2 text-sm",
        isError ? "border-danger/20 bg-danger-soft text-danger" : "border-success/20 bg-success-soft text-success",
      )}
    >
      {state.message}
    </div>
  );
}
