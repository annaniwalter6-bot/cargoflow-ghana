/** Supplier types (matches the suppliers.supplier_type check). */
export const SUPPLIER_TYPES = ["shipping_line", "terminal", "haulier", "customs", "government", "agent", "utility", "other"] as const;
export type SupplierType = (typeof SUPPLIER_TYPES)[number];
export const SUPPLIER_TYPE_LABELS: Record<SupplierType, string> = {
  shipping_line: "Shipping line",
  terminal: "Terminal / port",
  haulier: "Haulier",
  customs: "Customs broker",
  government: "Government agency",
  agent: "Agent",
  utility: "Utility",
  other: "Other",
};
export const supplierTypeLabel = (t: string) => SUPPLIER_TYPE_LABELS[t as SupplierType] ?? t;

export type BillState = "paid" | "part_paid" | "unpaid";
/** Bill state from its unpaid part (the balance owed sits on the newest bills). */
export function billState(amountBase: number, unpaidBase: number): BillState {
  if (unpaidBase <= 0) return "paid";
  return unpaidBase < amountBase ? "part_paid" : "unpaid";
}
export const BILL_STATE_LABELS: Record<BillState, string> = { paid: "Paid", part_paid: "Part paid", unpaid: "Unpaid" };
