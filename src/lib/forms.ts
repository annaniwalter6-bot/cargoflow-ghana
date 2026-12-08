import { z } from "zod";

/** Result shape shared by all server actions used with `useActionState`. */
export type ActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** Field name → first error message. */
  fieldErrors?: Record<string, string>;
};

export const idleState: ActionState = { status: "idle" };

export function errorState(message: string, fieldErrors?: Record<string, string>): ActionState {
  return { status: "error", message, fieldErrors };
}

export function successState(message?: string): ActionState {
  return { status: "success", message };
}

/** Converts a zod error into per-field messages. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const flat = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
  const out: Record<string, string> = {};
  for (const [field, messages] of Object.entries(flat)) {
    const first = messages?.[0];
    if (first) out[field] = first;
  }
  return out;
}

/** Reads a FormData entry as a trimmed string ("" when missing / not a string). */
export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}
