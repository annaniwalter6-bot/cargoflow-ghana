/**
 * RBAC catalogue — roles, permissions and the role → permission matrix.
 *
 * This file is the authoring source for the seed in
 * `supabase/migrations/*_rbac_catalogue.sql`. PostgreSQL (RLS) is the
 * authority at runtime; `src/lib/auth/rbac-catalogue.test.ts` fails if this file
 * and the SQL seed ever drift apart.
 *
 * NOTE: keep this file free of imports and of non-erasable TypeScript syntax
 * (enums, namespaces) so `scripts/gen-rbac-sql.mjs` can load it directly.
 */

export type PermissionDef = {
  key: string;
  description: string;
  category: "company" | "members" | "clients" | "settings" | "audit" | "operations" | "finance";
  /** Financial permissions can only be held by roles with `canHoldFinancial`. */
  financial: boolean;
};

export const PERMISSION_DEFS = [
  { key: "company.view", description: "View company profile", category: "company", financial: false },
  { key: "company.manage", description: "Edit company profile", category: "company", financial: false },

  { key: "members.view", description: "View staff members and their roles", category: "members", financial: false },
  { key: "members.manage", description: "Add, change or suspend staff memberships", category: "members", financial: false },

  { key: "clients.view", description: "View client records and contacts", category: "clients", financial: false },
  { key: "clients.create", description: "Create client records", category: "clients", financial: false },
  { key: "clients.update", description: "Edit client records and contacts", category: "clients", financial: false },
  { key: "clients.delete", description: "Delete client records", category: "clients", financial: false },
  { key: "clients.portal_manage", description: "Grant or revoke client portal access", category: "clients", financial: false },

  { key: "settings.view", description: "View system settings", category: "settings", financial: false },
  { key: "settings.manage", description: "Change system settings", category: "settings", financial: false },

  { key: "audit.view", description: "View the audit log", category: "audit", financial: false },

  { key: "shipments.view", description: "View shipments", category: "operations", financial: false },
  { key: "shipments.manage_import", description: "Create and edit import shipments, their status and containers", category: "operations", financial: false },
  { key: "shipments.manage_export", description: "Create and edit export shipments, their status and containers", category: "operations", financial: false },
  { key: "workflows.manage", description: "Customise import and export milestone templates", category: "operations", financial: false },
  { key: "vessels.view", description: "View vessel schedules", category: "operations", financial: false },
  { key: "vessels.manage", description: "Enter, import and update vessel schedules", category: "operations", financial: false },
  { key: "documents.view", description: "View shipment documents", category: "operations", financial: false },
  { key: "documents.manage", description: "Upload and manage shipment documents", category: "operations", financial: false },
  { key: "tasks.view", description: "View tasks", category: "operations", financial: false },
  { key: "tasks.manage", description: "Create and assign tasks", category: "operations", financial: false },
  { key: "reports.operational.view", description: "View operational reports", category: "operations", financial: false },
  { key: "compliance.view", description: "View customs declarations, permits and release status", category: "operations", financial: false },
  { key: "compliance.manage", description: "Record customs declarations, permits and release status", category: "operations", financial: false },
  { key: "containers.record", description: "Record container numbers, seals and weights at the depot", category: "operations", financial: false },

  { key: "finance.view", description: "View the financial ledger and transactions", category: "finance", financial: true },
  { key: "finance.manage", description: "Record expenses, receipts and disbursements", category: "finance", financial: true },
  { key: "invoices.view", description: "View invoices", category: "finance", financial: true },
  { key: "invoices.draft", description: "Draft invoices", category: "finance", financial: true },
  { key: "invoices.approve", description: "Approve and issue invoices", category: "finance", financial: true },
  { key: "reports.financial.view", description: "View financial and profitability reports", category: "finance", financial: true },
] as const satisfies readonly PermissionDef[];

export type Permission = (typeof PERMISSION_DEFS)[number]["key"];

export const ALL_PERMISSIONS: readonly Permission[] = PERMISSION_DEFS.map((p) => p.key);
export const FINANCIAL_PERMISSIONS: readonly Permission[] = PERMISSION_DEFS.filter((p) => p.financial).map(
  (p) => p.key,
);

export type RoleDef = {
  key: string;
  name: string;
  description: string;
  /** Portal role: isolated from staff accounts, never a company member. */
  isClient: boolean;
  /** Only these roles may ever be granted financial permissions. */
  canHoldFinancial: boolean;
  sortOrder: number;
};

export const ROLE_DEFS = [
  { key: "super_admin", name: "Super Administrator", description: "Full control of the company workspace, users and settings.", isClient: false, canHoldFinancial: true, sortOrder: 10 },
  { key: "managing_director", name: "Managing Director", description: "Company oversight, financial access and invoice approval.", isClient: false, canHoldFinancial: true, sortOrder: 20 },
  { key: "accountant", name: "Accountant", description: "Finance, ledger and invoice drafting. Cannot approve invoices.", isClient: false, canHoldFinancial: true, sortOrder: 30 },
  { key: "operations_manager", name: "Operations Manager", description: "Runs shipments, documents and tasks. No financial access.", isClient: false, canHoldFinancial: false, sortOrder: 40 },
  { key: "export_officer", name: "Export Officer", description: "Handles export shipments.", isClient: false, canHoldFinancial: false, sortOrder: 50 },
  { key: "import_officer", name: "Import Officer", description: "Handles import shipments.", isClient: false, canHoldFinancial: false, sortOrder: 60 },
  { key: "documentation_officer", name: "Documentation Officer", description: "Prepares and manages shipment documents.", isClient: false, canHoldFinancial: false, sortOrder: 70 },
  { key: "operations_staff", name: "Operations Staff", description: "Read-mostly operational access; field officers record container numbers, seals and weights at the depot.", isClient: false, canHoldFinancial: false, sortOrder: 80 },
  { key: "client", name: "Client", description: "Customer portal user. Sees only their own client records.", isClient: true, canHoldFinancial: false, sortOrder: 90 },
] as const satisfies readonly RoleDef[];

export type RoleKey = (typeof ROLE_DEFS)[number]["key"];
export const ROLE_KEYS: readonly RoleKey[] = ROLE_DEFS.map((r) => r.key);

const OPS_FULL: Permission[] = [
  "shipments.view", "shipments.manage_import", "shipments.manage_export",
  "workflows.manage", "vessels.view", "vessels.manage",
  "documents.view", "documents.manage",
  "tasks.view", "tasks.manage",
  "reports.operational.view",
  "compliance.view",
  "containers.record",
];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  super_admin: ALL_PERMISSIONS,
  managing_director: [
    "company.view", "members.view",
    "clients.view", "clients.create", "clients.update",
    "settings.view", "audit.view",
    ...OPS_FULL,
    "compliance.manage",
    "finance.view", "finance.manage",
    "invoices.view", "invoices.draft", "invoices.approve",
    "reports.financial.view",
  ],
  accountant: [
    "company.view",
    "clients.view",
    "vessels.view", "shipments.view", "documents.view", "compliance.view",
    "reports.operational.view",
    "finance.view", "finance.manage",
    "invoices.view", "invoices.draft",
    "reports.financial.view",
  ],
  operations_manager: [
    "company.view", "members.view",
    "clients.view", "clients.create", "clients.update", "clients.portal_manage",
    "settings.view",
    ...OPS_FULL,
  ],
  // Direction-scoped (owner decision 2026-12-08): export officers manage exports only.
  export_officer: [
    "company.view", "clients.view",
    "vessels.view", "vessels.manage", "shipments.view", "shipments.manage_export",
    "documents.view", "documents.manage", "tasks.view", "compliance.view",
  ],
  // Direction-scoped (owner decision 2026-12-08): import officers manage imports only.
  import_officer: [
    "company.view", "clients.view",
    "vessels.view", "vessels.manage", "shipments.view", "shipments.manage_import",
    "documents.view", "documents.manage", "tasks.view", "compliance.view",
  ],
  // Customs & Port is kept by documentation officers (owner decision 2026-12-09).
  documentation_officer: [
    "company.view", "clients.view",
    "vessels.view", "shipments.view",
    "documents.view", "documents.manage", "tasks.view",
    "compliance.view", "compliance.manage",
  ],
  // Field officers hold this role: they record containers at the depot (owner workflow 2026-12-09).
  operations_staff: [
    "company.view", "clients.view",
    "vessels.view", "shipments.view", "documents.view", "tasks.view", "compliance.view",
    "containers.record",
  ],
  client: [],
};

/** Roles allowed to hold financial permissions (derived, for tests/UI). */
export const FINANCIAL_ROLE_KEYS: readonly RoleKey[] = ROLE_DEFS.filter((r) => r.canHoldFinancial).map(
  (r) => r.key,
);

export function roleHasPermission(role: RoleKey, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
