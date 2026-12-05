import type { LucideIcon } from "lucide-react";
import {
  CalendarClock,
  ChartColumn,
  Container,
  FileText,
  History,
  Landmark,
  LayoutDashboard,
  ListChecks,
  ReceiptText,
  Settings,
  ShieldCheck,
  Ship,
  Users,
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
    ],
  },
  {
    label: "Operations",
    modules: [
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
        title: "Clients & Bookings",
        description: "Client accounts, contacts and booking intake.",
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
        slug: "vessels",
        title: "Vessel Schedules",
        description: "Vessel calls, ETA/ETD tracking and voyage assignments.",
        icon: CalendarClock,
        area: "operations",
        phase: 3,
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
        phase: 3,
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
        title: "Transactions",
        description: "Shipment expenses, client receipts, disbursements and ledger.",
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
        phase: 5,
      },
      {
        slug: "reports",
        title: "Reports",
        description: "Daily to yearly and seasonal operational and financial reports.",
        icon: ChartColumn,
        area: "finance",
        phase: 8,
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
