# ADR 0019 — Containers and documents shared with the client; VGM screens hidden

Date: 2026-12-10 · Status: proposed (awaiting owner approval)

## Context

Owner, 2026-12-10: "when container numbers are shared (saved in pdf), every staff/client sees it. Users currently upload all documents tied to the shipment for record keeping (under each booking/BL)." Answers to follow-up questions:

- clients see the documents on the shipment, with a **tick box per document** ("Client can see this document", on by default) so staff can keep internal papers private;
- a **container list PDF** per booking, for staff and client;
- **hide VGM for now** (VGMs go to the shipping line outside CargoFlow; the weighbridge ticket can be uploaded as a document).

## Decision

1. **Portal shipment page** `/portal/shipments/[id]`, linked from the portal overview ("Containers and documents"):
   - booking and vessel facts, including the B/L number;
   - every container: number, size, seal and latest movement;
   - every document shared with the client, with download.
2. **Database** (migration `20261210140000_portal_shipment_files.sql`): client-safe SECURITY DEFINER functions, as for portal invoices.
   - `shipment_documents.client_visible` (default true). Staff with `documents.manage` set it on upload and switch it later ("Share with client" / "Hide from client"); changes are audited.
   - Functions: `portal_get_shipment`, `portal_shipment_containers`, `portal_shipment_documents`, `portal_get_document`.
   - Access is checked by `app.portal_can_read_shipment`: own client's shipments, never cancelled ones.
   - Only documents with `client_visible` are listed or downloadable. A Storage read policy lets portal users sign **only those registered files** of those shipments.
   - Portal users still have no RLS access to the underlying tables.
   - No money columns.
   - pgTAP: `140_portal_shipment_files.test.sql`.
3. **Container list PDF** (`src/features/shipments/container-list.ts`): company header, booking / B/L / vessel, a summary by size with TEU, and a table of containers.
   - Staff: `GET /api/shipments/[id]/containers` (`shipments.view`), with a button on the case file's Containers tab.
   - Client: `GET /api/portal/shipments/[id]/containers`.
   - Portal documents: `GET /api/portal/documents/[id]` (60-second signed URL).
   - All downloads are audited.
4. **Staff see the sharing state**: "Client can see" / "Internal" on the case file's Documents tab (with the switch) and in the Documents register; the upload form has the tick box.
5. **VGM hidden** behind `VGM_ENABLED = false` (`src/features/paperwork/constants.ts`).
   - Hidden: the weight form at the depot, the VGM card (the case tab is now "B/L & SI"), the VGM count on Reports, and the VGM column in the shipment report.
   - Tables, rules and pgTAP stay; set the flag to `true` to bring the screens back.

## Consequences

- Documents are shared by default; staff untick the box for internal papers (e.g. supplier cost notes).
- Clients see container numbers as soon as they are recorded at the depot.
