import { describe, expect, it } from "vitest";
import { z } from "zod";

import { errorState, formString, formValues, idleState, successState, zodFieldErrors } from "./forms";
import { initialsFor } from "./initials";

describe("form state helpers", () => {
  it("builds idle, success and error states", () => {
    expect(idleState).toEqual({ status: "idle" });
    expect(successState("Saved.")).toEqual({ status: "success", message: "Saved." });
    expect(errorState("Nope", { name: "Required" })).toEqual({ status: "error", message: "Nope", fieldErrors: { name: "Required" } });
    expect(errorState("Nope", undefined, { name: "Ama" })).toEqual({
      status: "error",
      message: "Nope",
      fieldErrors: undefined,
      values: { name: "Ama" },
    });
  });

  it("maps zod issues to the first message per field", () => {
    const schema = z.object({ name: z.string().min(2, "Too short").regex(/x/, "Needs x"), age: z.number() });
    const result = schema.safeParse({ name: "a", age: "nope" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = zodFieldErrors(result.error);
      expect(errors.name).toBe("Too short");
      expect(Object.keys(errors).sort()).toEqual(["age", "name"]);
    }
  });

  it("reads FormData entries as trimmed strings", () => {
    const fd = new FormData();
    fd.set("name", "  Ama  ");
    fd.set("file", new Blob(["x"]));
    expect(formString(fd, "name")).toBe("Ama");
    expect(formString(fd, "missing")).toBe("");
    expect(formString(fd, "file")).toBe("");
    expect(formValues(fd, ["name", "missing"])).toEqual({ name: "Ama", missing: "" });
  });
});

describe("initialsFor", () => {
  it("uses the first and last name", () => {
    expect(initialsFor("Ama Serwaa Mensah", "a@x.com")).toBe("AM");
  });

  it("uses the first two letters of a single name", () => {
    expect(initialsFor("kofi", "k@x.com")).toBe("KO");
  });

  it("falls back to the email, then to a question mark", () => {
    expect(initialsFor("  ", "yaw@example.com")).toBe("YA");
    expect(initialsFor("", "")).toBe("?");
  });
});
