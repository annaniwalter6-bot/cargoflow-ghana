# Phase 2 — owner requirements (verbatim, received 2026-12-08)

> This is the owner's Phase 2 prompt. It is the source of truth for Phase 2 scope.
> Interpretation and design live in `docs/phase-2-plan.md`.

CARGOFLOW GHANA — PHASE 2 IMPLEMENTATION
Implement the complete shipment and logistics management module.

1. CLIENT MANAGEMENT
Implement:
* Create and edit client records.
* Company and individual client contacts.
* Client search.
* Client status.
* Client shipment history.
* Credit terms.
* Client detail pages.

2. SHIPMENT MANAGEMENT
Support:
* Import shipments.
* Export shipments.

Generate unique references:
* CFG-IMP-YYYY-XXXXX
* CFG-EXP-YYYY-XXXXX

Build complete shipment creation, editing, viewing, searching and filtering.
Shipment fields must include:
* Shipment reference.
* Client.
* Direction.
* Booking reference.
* Commodity.
* Quantity.
* Weight.
* Shipping line.
* Vessel.
* Voyage.
* Port of loading.
* Port of discharge.
* Final destination.
* Shipment date.
* Assigned staff.
* Priority.
* Operational status.

Support multiple containers per shipment.

3. OPERATIONAL WORKFLOWS
Create separate configurable import and export milestone workflows.
Every milestone must support:
* Status.
* Responsible staff member.
* Date and timestamp.
* Notes.
* Supporting documents.
* Completion history.

Allow authorized managers to customize milestone templates.
Do not make every milestone compulsory for every shipment.

4. CONTAINER MANAGEMENT
Implement:
* Container master records.
* Container number validation.
* Container sizes and types.
* Shipping line association.
* Seal number.
* Container movement history.
* Empty container collection.
* Stuffing.
* Terminal gate-in.
* Vessel loading.
* Discharge.
* Empty return.
* Free-time expiry.
* Demurrage and detention tracking.

Build alerts for upcoming and overdue container deadlines.

5. VESSEL SCHEDULES
Build a dedicated vessel schedule module.
Fields:
* Vessel name.
* IMO number where available.
* Shipping line.
* Voyage.
* Port.
* Terminal.
* ETA.
* ETD.
* Actual arrival.
* Actual departure.
* Manifest reference where available.
* Source.
* Last verified date.

Support:
* Manual schedule entry.
* CSV/Excel import.
* Schedule updates.
* Change history.
* Search and filtering.
* Linking vessels to shipments.

Create an integration adapter architecture for future authorized MPS Ghana and ICUMS schedule connections.
Do not scrape protected portals or invent API endpoints.

6. TASK MANAGEMENT
Implement:
* Staff assignments.
* Task creation.
* Task deadlines.
* Task priorities.
* Task completion.
* Overdue alerts.
* Shipment-linked activity history.

7. DASHBOARD
Connect the dashboard to real database records:
* Active import shipments.
* Active export shipments.
* Completed shipments.
* Containers in transit.
* Upcoming vessel arrivals.
* Delayed shipments.
* Overdue tasks.

8. TESTING
Test shipment creation, reference generation, container relationships, milestone history, permissions and operational reporting.
Ensure financial information remains inaccessible to unauthorized operational users.
Do not build finance or invoicing in this phase.
