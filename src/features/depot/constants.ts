import type { ContainerEventType, Direction } from "@/features/shipments/constants";

/** Movements a field officer can record at the depot or terminal gate. */
export const DEPOT_EVENTS = ["empty_collected", "stuffed", "gate_in", "gate_out", "empty_returned"] as const satisfies readonly ContainerEventType[];
export type DepotEvent = (typeof DEPOT_EVENTS)[number];

/** Default movement offered when a container is first recorded on a case. */
export const DEFAULT_DEPOT_EVENT: Record<Direction, DepotEvent | ""> = {
  export: "empty_collected",
  import: "",
};

/** Case statuses on which depot entry is allowed (matches the database check). */
export const DEPOT_OPEN_STATUSES = ["booked", "in_progress", "on_hold"] as const;
