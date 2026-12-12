import { describe, expect, it } from "vitest";

import { ROLE_KEYS, ROLE_PERMISSIONS } from "@/lib/auth/permissions";

import { ALL_MODULES, MODULE_PERMISSIONS, canAccessModule, getBreadcrumbs, getVisibleGroups } from "./navigation";

const slugsFor = (perms: readonly string[]) => getVisibleGroups(perms).flatMap((g) => g.modules.map((m) => m.slug));
const FINANCE_SLUGS = ["finance", "invoices", "payments", "suppliers"];

describe("navigation filtering", () => {
  it("only references modules that exist", () => {
    const slugs = ALL_MODULES.map((m) => m.slug);
    for (const slug of Object.keys(MODULE_PERMISSIONS)) expect(slugs).toContain(slug);
  });

  it("shows every module to super_admin", () => {
    expect(slugsFor(ROLE_PERMISSIONS.super_admin)).toEqual(ALL_MODULES.map((m) => m.slug));
  });

  it("hides finance modules from every non-financial staff role", () => {
    for (const role of ["operations_manager", "export_officer", "import_officer", "documentation_officer", "operations_staff"] as const) {
      const visible = slugsFor(ROLE_PERMISSIONS[role]);
      for (const slug of FINANCE_SLUGS) expect(visible, `${role} sees ${slug}`).not.toContain(slug);
    }
  });

  it("shows finance modules to the accountant", () => {
    const visible = slugsFor(ROLE_PERMISSIONS.accountant);
    for (const slug of FINANCE_SLUGS) expect(visible).toContain(slug);
    expect(visible).not.toContain("audit");
    expect(visible).not.toContain("admin");
  });

  it("shows operations staff only operational modules and the dashboard", () => {
    expect(slugsFor(ROLE_PERMISSIONS.operations_staff)).toEqual([
      "dashboard",
      "bookings",
      "shipments",
      "clients",
      "containers",
      "depot",
      "vessels",
      "documents",
      "tasks",
      "compliance",
    ]);
  });

  it("drops empty groups", () => {
    const groups = getVisibleGroups(ROLE_PERMISSIONS.operations_staff);
    expect(groups.map((g) => g.label)).toEqual(["Overview", "Operations"]);
    for (const g of groups) expect(g.modules.length).toBeGreaterThan(0);
  });

  it("shows only unrestricted modules when no permissions are held", () => {
    expect(slugsFor([])).toEqual(["dashboard"]);
  });

  it("canAccessModule agrees with getVisibleGroups for every role", () => {
    for (const role of ROLE_KEYS) {
      const perms = ROLE_PERMISSIONS[role];
      const visible = slugsFor(perms);
      for (const m of ALL_MODULES) expect(visible.includes(m.slug)).toBe(canAccessModule(m.slug, perms));
    }
  });

  it("treats reports as visible with either operational or financial report access", () => {
    expect(canAccessModule("reports", ["reports.operational.view"])).toBe(true);
    expect(canAccessModule("reports", ["reports.financial.view"])).toBe(true);
    expect(canAccessModule("reports", ["shipments.view"])).toBe(false);
  });
});

describe("getBreadcrumbs", () => {
  it("labels modules and known sub-pages", () => {
    expect(getBreadcrumbs("/clients")).toEqual([{ href: "/clients", label: "Clients" }]);
    expect(getBreadcrumbs("/clients/new")).toEqual([
      { href: "/clients", label: "Clients" },
      { href: "/clients/new", label: "New" },
    ]);
    expect(getBreadcrumbs("/profile")).toEqual([{ href: "/profile", label: "My profile" }]);
  });

  it("skips unknown segments such as record ids", () => {
    expect(getBreadcrumbs("/clients/3f1c2a")).toEqual([{ href: "/clients", label: "Clients" }]);
    expect(getBreadcrumbs("/")).toEqual([]);
  });
});
