# ADR 0010 — Phase 5 (steps 1–3): client booking requests and the case file

Date: 2026-12-09 · Status: proposed (awaiting owner approval)

## Context

The owner described the real workflow: clients log on and make a booking; the
agency receives it; an operations supervisor/manager picks it up; the space is
booked on the shipping line's portal; a "case" is then opened in CargoFlow and
everything about the shipment is recorded under it (containers, vessel,
shipping line, ETA/ETD, stakeholders …). The app must stay simple to navigate
while remaining professional.

Until now only staff could create bookings ("clients cannot create bookings").
The owner changed that decision on 2026-12-09: **clients may submit booking
requests; they still cannot create or edit shipments.**

## Decision

1. **Booking requests** (`booking_requests`, migration `20261209140000`).
   - Numbered `BR-YYYY-NNNNN`, gap-free per company and year.
   - Status flow: `submitted` → `in_review` (picked up) → `accepted` | `declined`; the client may `cancel` until a decision.
   - Portal users have **no table access**. They use client-safe SECURITY DEFINER functions:
     - `portal_submit_booking_request` (own active client only, idempotent via `submission_id`, no past dates, FCL needs a container count);
     - `portal_list_booking_requests` (no staff names);
     - `portal_cancel_booking_request`.
   - Staff read requests through RLS (`shipments.view`) and change them only through `pick_up_` / `accept_` / `decline_booking_request`. These require `shipments.manage_<direction>`, so import officers handle imports only and export officers exports only.
   - **Accepting opens the case**: a normal shipment insert. All existing shipment triggers apply: CFG reference, status Booked, milestone templates, active-client and assignee checks. It records the shipping line booking number, shipping line and case owner when given, and links the request to the shipment. The client sees the request as "Confirmed" with the shipment reference, and the shipment appears in their portal.
   - The decline reason is shown to the client. Every change is audited (`audit_row_change`).
2. **Stakeholders** (`shipment_parties`): shipper, consignee, notify party, haulier, clearing agent, depot, shipping line contact, surveyor and other.
   - Staff only, never in the portal.
   - Written by managers of the shipment's direction; locked once the shipment is completed or cancelled.
3. **Case file UI.** `/shipments/[id]` becomes a tabbed case file: a progress strip (Booked → In progress → Completed, milestone bar, next milestone) and the tabs Overview, Milestones, Containers, Documents, Tasks and Activity.
   - Overview groups booking, vessel and cargo facts, the status control, the originating client request and the stakeholders.
   - Activity now also shows the request events and stakeholder changes.
4. **Navigation.**
   - New "Booking Requests" item (inbox with New / In review / Done), with a badge for new requests and a notification-popover alert.
   - "Clients & Bookings" is renamed "Clients".
   - Portal gets a "Bookings" tab and a "Request a booking" button.

No new permissions were needed; the RBAC catalogue is unchanged.

## Consequences

- Staff can still create shipments directly (walk-in and phone bookings).
- Deferred to later steps:
  - document upload from the portal;
  - field-officer role and mobile container entry;
  - VGM tracking;
  - shipment expenses (the missing Phase 4 Task 4);
  - per-shipment report;
  - CEO overview and season report;
  - email/SMS notifications (alerts are in-app only).
