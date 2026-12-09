# ADR 0013 — Shared MPS Tema berthing schedule

Status: proposed (2026-12-09)

## Context
The MPS Tema berthing schedule (ADR 0011) is public port information, the same for every forwarder. With self-service
companies (ADR 0012) it was still imported into Pincale Bridge only. Owner decision 2026-12-09: share the vessel schedule
across all companies (tracking by aggregator deferred).

## Decision
- Each report is stored once in `mps_berthing_reports` (platform level, append-only, no app-user access).
- `app.import_mps_berthing_schedule_all()` (service role) applies it to **every active company** through the existing
  per-company `app.import_mps_berthing_schedule()`. Each company keeps its own copy of the port calls, so shipments still
  link to a schedule inside their own company, per-company RLS and history are unchanged, and linked open shipments in
  every company follow the vessel. One company failing does not stop the others.
- `platform_set_company_status()` applies the latest report when a company becomes active (approval or reactivation),
  so new companies see the current Tema schedule at once; it never blocks the approval.
- `scripts/mps-berthing.mjs --all-companies` prints the shared import; `--company-id` still imports into one company.

## Consequences
- Data is duplicated per company (about 30–40 port calls per report) — negligible, and it keeps tenant isolation simple.
- The scheduled task must use `--all-companies`.
- The report still comes from the owner's Gmail; a per-company inbound address remains a later option.
