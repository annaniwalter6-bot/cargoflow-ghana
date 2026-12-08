import { z } from "zod";

/**
 * Public (browser-safe) environment variables.
 *
 * NEXT_PUBLIC_* values are inlined at build time, so each one must be
 * referenced literally (no dynamic `process.env[key]` access).
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ message: "NEXT_PUBLIC_SUPABASE_URL must be a valid URL" }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(20, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing or too short"),
  NEXT_PUBLIC_APP_URL: z.url().optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export class EnvValidationError extends Error {
  constructor(scope: "public" | "server", issues: z.core.$ZodIssue[]) {
    const details = issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
    super(`Invalid ${scope} environment variables:\n${details}\nSee docs/environment.md.`);
    this.name = "EnvValidationError";
  }
}

export function parsePublicEnv(source: Record<string, string | undefined>): PublicEnv {
  const result = publicEnvSchema.safeParse(source);
  if (!result.success) throw new EnvValidationError("public", result.error.issues);
  return result.data;
}

let cached: PublicEnv | undefined;

export function getPublicEnv(): PublicEnv {
  cached ??= parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
  });
  return cached;
}

/** True when the minimum Supabase configuration is present (does not throw). */
export function isSupabaseConfigured(): boolean {
  try {
    getPublicEnv();
    return true;
  } catch {
    return false;
  }
}
