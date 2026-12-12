import type { LucideIcon } from "lucide-react";

import { hasAnyPermission, type Permission } from "@/lib/auth/permissions";
import {
  CalendarClock,
  ChartColumn,
  Container,
  Factory,
  FileText,
  History,
  Inbox,
  Landmark,
  LayoutDashboard,
  ListChecks,
  ReceiptText,
  Truck,
  Settings,
  ShieldCheck,
  Ship,
  Users,
  Wallet,
} from "lucide-react";

/**
 * Access area of a module. Used from Phase 1 to filter navigation by role;
 * the authoritative check always happens on the server and in RLS.
 */
export type ModuleArea = "general" | "operations" | "finance" | "administration";

export interface AppModule {
  /** URL segment, e.g. `shipments` → `/shipments`. */
  slug: string;
  title: string;
  /** One-line summary shown in placeholders and tooltips. */
  description: string;
  icon: LucideIcon;
  area: ModuleArea;
  /** Roadmap phase in which the module is delivered. */
  phase: number;
}

export interface NavGroup {
  label: string;
  modules: AppModule[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    modules: [
      {
        slug: "dashboard",
        title: "Dashboard",
        description: "Operational and financial KPIs across all active shipments.",
        icon: LayoutDashboard,
        area: "general",
        phase: 8,
      },
      {
        slug: "reports",
        title: "Reports",
        description: "Every live shipment at a glance, per-shipment PDF reports and season totals.",
        icon: ChartColumn,
        area: "general",
        phase: 5,
      },
    ],
  },
  {
    label: "Operations",
    modules: [
      {
        slug: "bookings",
        title: "Booking Requests",
        description: "Bookings requested by clients in the portal: pick up, accept (opens the case) or decline.",
        icon: Inbox,
        area: "operations",
        phase: 5,
      },
      {
        slug: "shipments",
        title: "Shipments",
        description: "Import and export shipment files, milestones and status timeline.",
        icon: Ship,
        area: "operations",
        phase: 2,
      },
      {
        slug: "clients",
        title: "Clients",
        description: "Client accounts, contacts and portal access.",
        icon: Users,
        area: "operations",
        phase: 2,
      },
      {
        slug: "containers",
        title: "Containers",
        description: "Container numbers, types, seals, free days and demurrage exposure.",
        icon: Container,
        area: "operations",
        phase: 2,
      },
      {
        slug: "depot",
        title: "Depot Entry",
        description: "Field officers record container numbers, seals and weighbridge weights at the depot.",
        icon: Truck,
        area: "operations",
        phase: 5,
      },
      {
        slug: "vessels",
        title: "Vessel Schedules",
        description: "Vessel calls, ETA/ETD tracking, CSV import and links to shipments.",
        icon: CalendarClock,
        area: "operations",
        phase: 2,
      },
      {
        slug: "documents",
        title: "Documents",
        description: "Bills of lading, invoices, packing lists and permits per shipment.",
        icon: FileText,
        area: "operations",
        phase: 3,
      },
      {
        slug: "tasks",
        title: "Tasks",
        description: "Staff task assignment and follow-up per shipment.",
        icon: ListChecks,
        area: "operations",
        phase: 2,
      },
      {
        slug: "compliance",
        title: "Customs & Port",
        description: "ICUMS declarations, GPHA charges, permits and release status.",
        icon: ShieldCheck,
        area: "operations",
        phase: 6,
      },
    ],
  },
  {
    label: "Finance",
    modules: [
      {
        slug: "finance",
        title: "Expenses",
        description: "Shipment costs, operating costs and client disbursements, posted to the ledger.",
        icon: Landmark,
        area: "finance",
        phase: 4,
      },
      {
        slug: "invoices",
        title: "Invoices",
        description: "Invoice drafting, approval, issuance and credit notes.",
        icon: ReceiptText,
        area: "finance",
        phase: 4,
      },
      {
        slug: "payments",
        title: "Client Payments",
        description: "Client receipts, invoice allocations, receipts and reversals.",
        icon: Wallet,
        area: "finance",
        phase: 4,
      },
      {
        slug: "suppliers",
        title: "Suppliers",
        description: "Supplier bills, amounts owed, payments to suppliers and reversals.",
        icon: Factory,
        area: "finance",
        phase: 7,
      },
    ],
  },
  {
    label: "Administration",
    modules: [
      {
        slug: "admin",
        title: "System Administration",
        description: "Company profile, staff accounts, roles and settings.",
        icon: Settings,
        area: "administration",
        phase: 1,
      },
      {
        slug: "audit",
        title: "Audit Log",
        description: "Tamper-evident history of sensitive actions.",
        icon: History,
        area: "administration",
        phase: 1,
      },
    ],
  },
];

export const ALL_MODULES: AppModule[] = NAV_GROUPS.flatMap((g) => g.modules);

export function getModuleBySlug(slug: string): AppModule | undefined {
  return ALL_MODULES.find((m) => m.slug === slug);
}

/** Finds the module that owns a pathname, e.g. `/shipments/abc` → shipments. */
export function getModuleForPath(pathname: string): AppModule | undefined {
  const [first] = pathname.split("/").filter(Boolean);
  return first ? getModuleBySlug(first) : undefined;
}

/** Labels for pages that are not top-level modules (sub-pages and account pages). */
const EXTRA_SEGMENT_LABELS: Record<string, string> = {
  profile: "My profile",
  new: "New",
  edit: "Edit",
  import: "Import",
  workflows: "Milestone workflows",
};

export interface BreadcrumbEntry {
  href: string;
  label: string;
}

/**
 * Breadcrumb trail for a pathname (excluding the root "CargoFlow" crumb), e.g.
 * `/clients/new` → Clients › New. Unknown segments (such as record
 * ids) are skipped rather than echoed back into the UI.
 */
export function getBreadcrumbs(pathname: string): BreadcrumbEntry[] {
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: BreadcrumbEntry[] = [];
  let href = "";
  segments.forEach((segment, i) => {
    href += `/${segment}`;
    const label = i === 0 ? (getModuleBySlug(segment)?.title ?? EXTRA_SEGMENT_LABELS[segment]) : EXTRA_SEGMENT_LABELS[segment];
    if (label) crumbs.push({ href, label });
  });
  return crumbs;
}

/**
 * Permissions that unlock each module in the UI (any-of). Modules without an
 * entry are visible to every staff member. This only drives navigation and
 * page-level messaging — the database enforces the real access rules.
 */
export const MODULE_PERMISSIONS: Record<string, Permission[]> = {
  bookings: ["shipments.view"],
  shipments: ["shipments.view"],
  clients: ["clients.view"],
  containers: ["shipments.view"],
  depot: ["containers.record"],
  vessels: ["vessels.view"],
  documents: ["documents.view"],
  tasks: ["tasks.view"],
  compliance: ["compliance.view"],
  finance: ["finance.view"],
  invoices: ["invoices.view"],
  payments: ["finance.view"],
  suppliers: ["finance.view"],
  reports: ["reports.operational.view", "reports.financial.view"],
  // Not `company.view`: every staff role holds that, but administration is for
  // roles that manage members or settings (see docs/architecture.md §4).
  admin: ["members.view", "settings.view"],
  audit: ["audit.view"],
};

export function canAccessModule(slug: string, granted: readonly string[]): boolean {
  return hasAnyPermission(granted, MODULE_PERMISSIONS[slug]);
}

/** Navigation groups containing only the modules the user may open. */
export function getVisibleGroups(granted: readonly string[]): NavGroup[] {
  return NAV_GROUPS.map((g) => ({
    ...g,
    modules: g.modules.filter((m) => canAccessModule(m.slug, granted)),
  })).filter((g) => g.modules.length > 0);
}
