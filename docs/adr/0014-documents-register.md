# ADR 0014 — Documents register

Status: proposed (2026-12-09)

## Context
Shipment documents (private Storage bucket, metadata in `shipment_documents`, audited 60-second download links) were
built in Phase 2 but could only be seen per case file. The sidebar "Documents" module was still a placeholder.

## Decision
- `/documents` lists every document of the company, newest first (latest 200), with search (title, file name, and the
  shipment's reference, booking number, commodity or client), filters by type, import/export and upload period, and links
  to the audited download and to the case file's Documents tab.
- Staff with `documents.manage` can upload from the register: choose an open shipment, then the same browser upload +
  `registerDocumentAction` used on the case file (Storage RLS and table RLS unchanged).
- No migration; RLS (`documents.view` / `documents.manage`) is unchanged.

## Not yet
Per-document checklists (required documents per milestone or direction), VGM records, client-visible documents.
