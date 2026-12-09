# ADR 0015 — Customs & Port

Status: proposed (2026-12-09)

## Context
The "Customs & Port" module was a placeholder. ICUMS and GPHA/terminal systems are not connected (no authorised access),
so staff record what happens. Owner decisions (2026-12-09):
- references, statuses and dates only — no money (duty and port charges become shipment expenses, finance roles only);
- permits in use: FDA / GSA, EPA / phytosanitary, COCOBOD / export permits, import licences / exemptions;
- records are kept by documentation officers (plus Managing Director and Super Administrator).

## Decision
- RBAC: new `compliance.view` (every staff role) and `compliance.manage` (documentation officer, managing director, super
  admin), shipped as `20261210115900_rbac_catalogue_sync_compliance.sql` (generated `--sync`).
- Migration `20261210120000_customs_port.sql`:
  - `customs_declarations` (type, ICUMS number unique per company, status draft → lodged → under assessment / query →
    assessed → duty paid → released, or rejected / cancelled; stage dates auto-filled; a query needs details; lodging needs
    the number; duty receipt reference, no amount);
  - `shipment_permits` (type, agency, number, status required → applied → approved / rejected / expired / not required,
    applied / issued / expiry dates, optional link to a document on the same case);
  - `shipment_clearance` (one per shipment: customs release, port charges paid, DO, terminal release, gate out for imports;
    gate in, customs release, loaded for exports);
  - all three: RLS on the new permissions, audit trigger, company lock, frozen once the case is cancelled;
  - function `shipment_compliance(company)` (security invoker; a view would add a relationship to every shipment FK in the generated types) with the latest active declaration, permit counts, next expiry and a
    derived stage.
- UI: case file tab "Customs & port" (`CustomsPanel`), `/compliance` overview with stage tiles, search, import/export
  filter and a "permits needing attention" list.

## Not yet
ICUMS/GPHA integrations, duty and charge amounts (finance step), client-portal visibility of release status.
