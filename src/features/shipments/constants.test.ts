import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  CONTAINER_EVENT_TYPES,
  CONTAINER_SIZE_TYPES,
  DOCUMENT_TYPES,
  INCOTERMS,
  MILESTONE_STATUSES,
  PRIORITIES,
  QUANTITY_UNITS,
  SHIPMENT_STATUSES,
  STATUS_TRANSITIONS,
  managePermissionFor,
} from "./constants";

const MIG = join(process.cwd(), "supabase", "migrations");
const sql = (file: string) => readFileSync(join(MIG, file), "utf8");
const shipmentsSql = sql("20261208120200_shipments_workflows.sql");
const containersSql = sql("20261208120300_containers.sql");
const docsSql = sql("20261208120600_shipment_documents.sql");

/** Quoted values of the first `in (...)` list after the `column` definition line. */
function checkValues(source: string, column: string): string[] {
  const start = source.search(new RegExp(`\\n\\s+${column}\\s`));
  if (start === -1) throw new Error(`no column ${column}`);
  const m = /in \(([^)]*)\)/.exec(source.slice(start));
  if (!m) throw new Error(`no CHECK for ${column}`);
  return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}

describe("shipment vocabulary mirrors the database", () => {
  it("statuses, priorities, units, incoterms", () => {
    expect(checkValues(shipmentsSql, "status")).toEqual([...SHIPMENT_STATUSES]);
    expect(checkValues(shipmentsSql, "priority")).toEqual([...PRIORITIES]);
    expect(checkValues(shipmentsSql, "quantity_unit")).toEqual([...QUANTITY_UNITS]);
    expect(checkValues(shipmentsSql, "incoterm")).toEqual([...INCOTERMS]);
  });

  it("milestone statuses", () => {
    const section = shipmentsSql.slice(shipmentsSql.indexOf("create table public.shipment_milestones"));
    expect(checkValues(section, "status")).toEqual([...MILESTONE_STATUSES]);
  });

  it("container sizes and movement types", () => {
    expect(checkValues(containersSql, "size_type")).toEqual([...CONTAINER_SIZE_TYPES]);
    expect(checkValues(containersSql, "event_type")).toEqual([...CONTAINER_EVENT_TYPES]);
  });

  it("document types", () => {
    expect(checkValues(docsSql, "document_type")).toEqual([...DOCUMENT_TYPES]);
  });

  it("status transitions match app.shipment_status_change_allowed", () => {
    const fn = shipmentsSql.slice(shipmentsSql.indexOf("create function app.shipment_status_change_allowed"));
    const body = fn.slice(0, fn.indexOf("$$;"));
    const pairs = [...body.matchAll(/\('([a-z_]+)', '([a-z_]+)'\)/g)].map((m) => `${m[1]}>${m[2]}`).sort();
    const ts = Object.entries(STATUS_TRANSITIONS)
      .flatMap(([from, tos]) => tos.map((to) => `${from}>${to}`))
      .sort();
    expect(ts).toEqual(pairs);
  });

  it("completed and cancelled are final", () => {
    expect(STATUS_TRANSITIONS.completed).toEqual([]);
    expect(STATUS_TRANSITIONS.cancelled).toEqual([]);
  });

  it("maps directions to their management permission", () => {
    expect(managePermissionFor("import")).toBe("shipments.manage_import");
    expect(managePermissionFor("export")).toBe("shipments.manage_export");
  });

  it("references use the owner's CFG-IMP/CFG-EXP format", () => {
    expect(shipmentsSql).toContain(`new.reference := 'CFG-' || case new.direction when 'import' then 'IMP' else 'EXP' end`);
    expect(shipmentsSql).toContain("lpad(v_next::text, 5, '0')");
  });
});
