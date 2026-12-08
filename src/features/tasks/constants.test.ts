import { describe, expect, it } from "vitest";

import { createClientSchema, creditTermsSchema } from "@/features/clients/schemas";

import { createTaskSchema, isTaskOverdue } from "./constants";

describe("tasks", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  it("flags open tasks past their deadline as overdue", () => {
    expect(isTaskOverdue({ status: "open", due_at: "2026-12-08T11:59:00Z" }, now)).toBe(true);
    expect(isTaskOverdue({ status: "in_progress", due_at: "2026-12-01T00:00:00Z" }, now)).toBe(true);
    expect(isTaskOverdue({ status: "done", due_at: "2026-12-01T00:00:00Z" }, now)).toBe(false);
    expect(isTaskOverdue({ status: "open", due_at: null }, now)).toBe(false);
    expect(isTaskOverdue({ status: "open", due_at: "2026-12-09T00:00:00Z" }, now)).toBe(false);
  });

  it("validates new tasks", () => {
    const v = createTaskSchema.parse({ title: "Collect D/O", description: "", shipmentId: "", assignedTo: "", dueAt: "2026-12-10T09:00", priority: "high" });
    expect(v.dueAt).toBe("2026-12-10T09:00:00.000Z");
    expect(v.shipmentId).toBeNull();
    expect(createTaskSchema.safeParse({ title: "x", description: "", shipmentId: "", assignedTo: "", dueAt: "", priority: "high" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Valid", description: "", shipmentId: "", assignedTo: "", dueAt: "", priority: "asap" }).success).toBe(false);
  });
});

describe("clients (Phase 2)", () => {
  const base = { clientCode: "", name: "Kofi Mensah", clientType: "importer", tin: "", email: "", phone: "", address: "", notes: "" };
  it("supports company and individual clients", () => {
    expect(createClientSchema.parse(base).clientKind).toBe("company");
    expect(createClientSchema.parse({ ...base, clientKind: "individual" }).clientKind).toBe("individual");
    expect(createClientSchema.safeParse({ ...base, clientKind: "trust" }).success).toBe(false);
  });

  it("validates credit terms and keeps amounts as exact decimal strings", () => {
    const v = creditTermsSchema.parse({ paymentTermsDays: "30", creditLimit: "50,000.50", currency: "GHS", notes: "" });
    expect(v).toEqual({ paymentTermsDays: 30, creditLimit: "50000.50", currency: "GHS", notes: null });
    expect(creditTermsSchema.safeParse({ paymentTermsDays: "400", creditLimit: "", currency: "GHS", notes: "" }).success).toBe(false);
    expect(creditTermsSchema.safeParse({ paymentTermsDays: "30", creditLimit: "1.234", currency: "GHS", notes: "" }).success).toBe(false);
    expect(creditTermsSchema.safeParse({ paymentTermsDays: "30", creditLimit: "", currency: "EUR", notes: "" }).success).toBe(false);
  });
});
