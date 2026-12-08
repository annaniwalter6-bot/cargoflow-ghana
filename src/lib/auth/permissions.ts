export {
  ALL_PERMISSIONS,
  FINANCIAL_PERMISSIONS,
  FINANCIAL_ROLE_KEYS,
  PERMISSION_DEFS,
  ROLE_DEFS,
  ROLE_KEYS,
  ROLE_PERMISSIONS,
  roleHasPermission,
} from "./rbac-catalogue";
export type { Permission, RoleKey } from "./rbac-catalogue";

import type { Permission } from "./rbac-catalogue";

/** UI-level convenience only. The database (RLS) remains the authority. */
export function hasPermission(granted: readonly string[], permission: Permission): boolean {
  return granted.includes(permission);
}

/** True when no permission is required or at least one of `required` is granted. */
export function hasAnyPermission(granted: readonly string[], required?: readonly Permission[]): boolean {
  if (!required || required.length === 0) return true;
  return required.some((p) => granted.includes(p));
}
