import { describe, expect, it, vi } from "vitest";

import { EnvValidationError, parsePublicEnv } from "./public";

describe("parsePublicEnv", () => {
  it("accepts a valid configuration", () => {
    const env = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "x".repeat(20),
    });
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("http://127.0.0.1:54321");
  });

  it("throws a descriptive error for missing variables", () => {
    expect(() => parsePublicEnv({})).toThrow(EnvValidationError);
    expect(() => parsePublicEnv({})).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("rejects an invalid URL", () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k".repeat(30),
      }),
    ).toThrow(EnvValidationError);
  });
});

describe("health check", () => {
  it("reports unreachable on non-OK responses (no assumed connectivity)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "k".repeat(30));
    vi.resetModules();
    vi.doMock("server-only", () => ({}));
    const { checkSupabaseHealth } = await import("@/lib/supabase/health");
    const fetchMock = vi.fn().mockResolvedValue(new Response("nope", { status: 503 }));
    const result = await checkSupabaseHealth(fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ status: "unreachable", reason: "HTTP 503" });
    vi.unstubAllEnvs();
  });
});
