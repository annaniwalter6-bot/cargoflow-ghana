-- Phase 2 tests (A): shipments, references, milestone workflows, operational status,
-- client credit terms (financial isolation), portal. Rolled-back transaction.
begin;

create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------------------------------------------------------------------------
-- Helpers (rolled back with the transaction)
-- ---------------------------------------------------------------------------
create schema tests;
grant usage on schema tests to authenticated, anon;

create procedure tests.act_as(p_user uuid)
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('role', 'authenticated', true);
end $$;

create procedure tests.clear_claims()
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
end $$;
grant execute on procedure tests.act_as(uuid) to authenticated;

create function tests.affected(p_sql text) returns int
language plpgsql as $$
declare v int;
begin
  execute p_sql;
  get diagnostics v = row_count;
  return v;
end $$;
grant execute on function tests.affected(text) to authenticated;

create function tests.year() returns text language sql stable as
  $$ select extract(year from (now() at time zone 'Africa/Accra'))::int::text $$;
grant execute on function tests.year() to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). Company A2: one user per role + portal user; Company B2: admin.
--   ...01 super_admin  ...02 managing_director  ...03 accountant  ...04 operations_manager
--   ...05 export_officer  ...06 import_officer  ...07 documentation_officer
--   ...08 operations_staff  ...09 portal (client A1)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
select v.id::uuid, v.email, 'authenticated', 'authenticated' from (values
  ('a2000000-0000-0000-0000-000000000001', 'sa@a2.test'),
  ('a2000000-0000-0000-0000-000000000002', 'md@a2.test'),
  ('a2000000-0000-0000-0000-000000000003', 'acc@a2.test'),
  ('a2000000-0000-0000-0000-000000000004', 'om@a2.test'),
  ('a2000000-0000-0000-0000-000000000005', 'exp@a2.test'),
  ('a2000000-0000-0000-0000-000000000006', 'imp@a2.test'),
  ('a2000000-0000-0000-0000-000000000007', 'doc@a2.test'),
  ('a2000000-0000-0000-0000-000000000008', 'ops@a2.test'),
  ('a2000000-0000-0000-0000-000000000009', 'portal@a2.test'),
  ('b2000000-0000-0000-0000-000000000001', 'sa@b2.test')
) as v(id, email);

insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Company A2'),
  ('b0b0b0b0-0000-0000-0000-0000000000b2', 'Company B2');

insert into public.company_members (company_id, user_id, role_id)
select v.company_id::uuid, v.user_id::uuid, r.id
from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000002', 'managing_director'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000003', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000004', 'operations_manager'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000005', 'export_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000006', 'import_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000007', 'documentation_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000008', 'operations_staff'),
  ('b0b0b0b0-0000-0000-0000-0000000000b2', 'b2000000-0000-0000-0000-000000000001', 'super_admin')
) as v(company_id, user_id, role_key)
join public.roles r on r.key = v.role_key;

insert into public.clients (id, company_id, name, status, client_kind) values
  ('c3000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'Importer A1', 'active', 'company'),
  ('c3000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'Kofi Mensah', 'active', 'individual'),
  ('c3000000-0000-0000-0000-0000000000a3', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'Dormant A3', 'inactive', 'company'),
  ('c3000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b2', 'Trader B1', 'active', 'company');

insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'a2000000-0000-0000-0000-000000000009');

insert into public.shipping_lines (id, company_id, name, scac_code) values
  ('e1000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'Maersk', 'MAEU'),
  ('e1000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b2', 'MSC', 'MSCU');

-- Shipments created as postgres (no auth.uid()); the trigger assigns references.
--   S1 import A1, S2 export A2, S3 import A1, SB import B1
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity, internal_notes) values
  ('d2000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Frozen fish', 'staff only'),
  ('d2000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a2', 'export', 'fcl', 'Cocoa beans', null),
  ('d2000000-0000-0000-0000-000000000003', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'lcl', 'Spare parts', null),
  ('d2000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b2', 'c3000000-0000-0000-0000-0000000000b1', 'import', 'fcl', 'Rice', null);

-- ===========================================================================
-- 1. Structure and RBAC
-- ===========================================================================
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'every public table (including Phase 2 tables) has row level security enabled');
select is((select count(*)::int from public.permissions where key in ('shipments.create', 'shipments.update')), 0,
  'old undirected shipment permissions are gone');
select results_eq(
  $$select r.key::text from public.roles r join public.role_permissions rp on rp.role_id = r.id
     where rp.permission_key = 'shipments.manage_import' order by 1$$,
  $$values ('import_officer'), ('managing_director'), ('operations_manager'), ('super_admin')$$,
  'only import officers and managers can manage imports');
select results_eq(
  $$select r.key::text from public.roles r join public.role_permissions rp on rp.role_id = r.id
     where rp.permission_key = 'shipments.manage_export' order by 1$$,
  $$values ('export_officer'), ('managing_director'), ('operations_manager'), ('super_admin')$$,
  'only export officers and managers can manage exports');
select results_eq(
  $$select r.key::text from public.roles r join public.role_permissions rp on rp.role_id = r.id
     where rp.permission_key = 'workflows.manage' order by 1$$,
  $$values ('managing_director'), ('operations_manager'), ('super_admin')$$,
  'only managers can customise milestone templates');
select is(
  (select count(*)::int from public.role_permissions rp join public.roles r on r.id = rp.role_id
    join public.permissions p on p.key = rp.permission_key where p.is_financial and not r.can_hold_financial),
  0, 'no non-financial role holds a financial permission');

-- ===========================================================================
-- 2. References: CFG-IMP / CFG-EXP, gap-free per company / direction / year
-- ===========================================================================
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-000000000001'),
  'CFG-IMP-' || tests.year() || '-00001', 'first import gets CFG-IMP-<year>-00001');
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-000000000003'),
  'CFG-IMP-' || tests.year() || '-00002', 'the next import gets the next number');
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-000000000002'),
  'CFG-EXP-' || tests.year() || '-00001', 'exports have their own sequence');
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-0000000000b1'),
  'CFG-IMP-' || tests.year() || '-00001', 'each company has its own sequence');
select is((select status from public.shipments where id = 'd2000000-0000-0000-0000-000000000001'),
  'booked', 'new shipments start as booked (a booking)');
select is((select count(*)::int from public.shipment_status_events
  where shipment_id = 'd2000000-0000-0000-0000-000000000001' and from_status is null and to_status = 'booked'),
  1, 'the initial status is recorded in the history');

insert into public.shipments (id, company_id, client_id, direction, load_type, commodity, reference, status) values
  ('d2000000-0000-0000-0000-000000000004', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a2',
   'export', 'lcl', 'Shea butter', 'HACKED-1', 'completed');
select is((select reference || '/' || status from public.shipments where id = 'd2000000-0000-0000-0000-000000000004'),
  'CFG-EXP-' || tests.year() || '-00002/booked', 'reference and initial status cannot be chosen by the caller');

-- A failed insert does not consume a number (gap-free).
call tests.act_as('a2000000-0000-0000-0000-000000000001');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a3', 'import', 'fcl', 'Rejected')$$,
  '23514', null, 'inactive clients cannot be booked');
select lives_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Tiles')$$,
  'super admin can book an import');
select is((select reference from public.shipments where commodity = 'Tiles'),
  'CFG-IMP-' || tests.year() || '-00003', 'the rejected insert left no gap in the sequence');
select is((select created_by from public.shipments where commodity = 'Tiles'),
  'a2000000-0000-0000-0000-000000000001'::uuid, 'created_by is stamped from the session');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 3. Direction-scoped write access
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000006');  -- import officer
select lives_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity, priority, booking_reference,
      quantity, quantity_unit, gross_weight_kg, shipping_line_id, port_of_loading, port_of_discharge, final_destination, shipment_date)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Used vehicles', 'high',
      'MAEU123456', 3, 'units', 4500, 'e1000000-0000-0000-0000-0000000000a1', 'Antwerp', 'Tema', 'Kumasi', '2026-12-01')$$,
  'import officer can book an import with all Phase 2 fields');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a2', 'export', 'fcl', 'Cashew')$$,
  '42501', null, 'import officer cannot book an export');
select is(tests.affected($q$update public.shipments set vessel_name = 'X' where id = 'd2000000-0000-0000-0000-000000000002'$q$),
  0, 'import officer cannot edit an export (0 rows)');
select is(tests.affected($q$update public.shipments set vessel_name = 'MSC TEMA' where id = 'd2000000-0000-0000-0000-000000000001'$q$),
  1, 'import officer can edit an import');
select is((select count(*)::int from public.shipments), 6, 'import officer can view all of the company''s shipments');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'X')$$,
  '23514', null, 'commodity must be at least two characters');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity, shipping_line_id)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Rice', 'e1000000-0000-0000-0000-0000000000b1')$$,
  '23503', null, 'a shipment cannot use another company''s shipping line');
select throws_ok($$update public.shipments set status = 'completed' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'status cannot be updated directly');
select throws_ok($$update public.shipments set direction = 'export' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'direction is not updatable');
select throws_ok($$update public.shipments set reference = 'X' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'reference is not updatable');
select throws_ok($$delete from public.shipments where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'shipments cannot be deleted');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000005');  -- export officer
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Rice')$$,
  '42501', null, 'export officer cannot book an import');
select is(tests.affected($q$update public.shipments set vessel_name = 'MAERSK TEMA' where id = 'd2000000-0000-0000-0000-000000000002'$q$),
  1, 'export officer can edit an export');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000007');  -- documentation officer
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Rice')$$,
  '42501', null, 'documentation officer cannot book shipments');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000008');  -- operations staff
select ok((select count(*) from public.shipments) > 0, 'operations staff can view shipments');
select is(tests.affected($q$update public.shipments set vessel_name = 'X' where id = 'd2000000-0000-0000-0000-000000000001'$q$),
  0, 'operations staff cannot edit shipments');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 4. Tenant isolation
-- ===========================================================================
call tests.act_as('b2000000-0000-0000-0000-000000000001');  -- super admin B
select is((select count(*)::int from public.shipments), 1, 'B admin sees only company B shipments');
select is((select count(*)::int from public.shipment_milestones where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2'),
  0, 'B admin sees no A milestones');
select is((select count(*)::int from public.milestone_templates where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2'),
  0, 'B admin sees no A milestone templates');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Rice')$$,
  '42501', null, 'B admin cannot book into company A');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'in_progress')$$,
  '42501', null, 'B admin cannot change A shipment status');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000001');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000b1', 'import', 'fcl', 'Rice')$$,
  '23514', null, 'a shipment cannot reference another company''s client');
select throws_ok(
  $$update public.shipments set assigned_to = 'b2000000-0000-0000-0000-000000000001' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'assigned staff must belong to the same company');
select lives_ok(
  $$update public.shipments set assigned_to = 'a2000000-0000-0000-0000-000000000006' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  'a shipment can be assigned to a colleague');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 5. Milestone workflows
-- ===========================================================================
select is((select count(*)::int from public.milestone_templates
  where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2' and direction = 'import'), 11,
  'new companies get default import milestone templates');
select is((select count(*)::int from public.milestone_templates
  where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2' and direction = 'export'), 10,
  'new companies get default export milestone templates');
select ok((select bool_or(is_required) and bool_or(not is_required) from public.milestone_templates
  where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2'),
  'templates mix required and optional milestones (not every milestone is compulsory)');
select is((select count(*)::int from public.shipment_milestones where shipment_id = 'd2000000-0000-0000-0000-000000000001'),
  11, 'an import shipment receives the import milestones');
select is((select count(*)::int from public.shipment_milestones where shipment_id = 'd2000000-0000-0000-0000-000000000002'),
  10, 'an export shipment receives the export milestones');

-- Template customisation
call tests.act_as('a2000000-0000-0000-0000-000000000004');  -- operations manager
select lives_ok(
  $$insert into public.milestone_templates (company_id, direction, name, sort_order, is_required)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'import', 'FDA permit obtained', 65, false)$$,
  'operations manager can add a milestone template');
select is(tests.affected($q$update public.milestone_templates set is_active = false
  where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2' and name = 'Empty container returned'$q$),
  1, 'operations manager can deactivate a template');
select throws_ok($$delete from public.milestone_templates$$, '42501', null, 'templates are deactivated, not deleted');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000006');  -- import officer
select throws_ok(
  $$insert into public.milestone_templates (company_id, direction, name) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'import', 'Sneaky')$$,
  '42501', null, 'officers cannot customise templates');
select lives_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Pharma')$$,
  'officer books another import after the template change');
select is((select count(*)::int from public.shipment_milestones where shipment_id = (select id from public.shipments where commodity = 'Pharma')),
  11, 'new shipments use the customised active templates (one added, one deactivated)');
select ok(exists (select 1 from public.shipment_milestones
  where shipment_id = (select id from public.shipments where commodity = 'Pharma') and name = 'FDA permit obtained'),
  'the custom milestone is on the new shipment');
select is((select count(*)::int from public.shipment_milestones
  where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Empty container returned'),
  1, 'existing shipments keep their milestones when a template is deactivated');

-- Progressing milestones
select lives_ok(
  $$update public.shipment_milestones set status = 'completed', notes = 'Confirmed by Maersk'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Booking confirmed'$$,
  'import officer completes a milestone with a note');
select is(
  (select (completed_at is not null)::text || '/' || completed_by::text from public.shipment_milestones
    where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Booking confirmed'),
  'true/a2000000-0000-0000-0000-000000000006', 'completion date/time and person are stamped');
select is(
  (select from_status || '>' || to_status || ':' || note || ':' || created_by::text from public.shipment_milestone_events e
     join public.shipment_milestones m on m.id = e.milestone_id
    where m.shipment_id = 'd2000000-0000-0000-0000-000000000001' and m.name = 'Booking confirmed'),
  'pending>completed:Confirmed by Maersk:a2000000-0000-0000-0000-000000000006',
  'the completion is recorded in the milestone history');
select throws_ok(
  $$update public.shipment_milestones set status = 'not_applicable'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Customs release obtained'$$,
  '23514', null, 'a required milestone cannot be marked not applicable');
select lives_ok(
  $$update public.shipment_milestones set status = 'not_applicable'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Duty assessed and paid'$$,
  'an optional milestone can be marked not applicable');
select lives_ok(
  $$update public.shipment_milestones set responsible_id = 'a2000000-0000-0000-0000-000000000007', due_on = '2026-12-20'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Shipping documents received (B/L, invoice, packing list)'$$,
  'a responsible staff member and due date can be set');
select throws_ok(
  $$update public.shipment_milestones set responsible_id = 'b2000000-0000-0000-0000-000000000001'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'ICUMS declaration lodged'$$,
  '23514', null, 'the responsible person must belong to the company');
select lives_ok(
  $$insert into public.shipment_milestones (company_id, shipment_id, name, sort_order)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000001', 'Fumigation certificate', 25)$$,
  'an ad-hoc milestone can be added to a shipment');
select is(tests.affected($q$delete from public.shipment_milestones
  where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Fumigation certificate'$q$),
  1, 'ad-hoc milestones can be removed');
select is(tests.affected($q$delete from public.shipment_milestones
  where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Booking confirmed'$q$),
  0, 'template milestones cannot be removed');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000007');  -- documentation officer (responsible)
select is(tests.affected($q$update public.shipment_milestones set status = 'completed', notes = 'B/L and invoice filed'
  where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Shipping documents received (B/L, invoice, packing list)'$q$),
  1, 'the responsible staff member can complete their milestone');
select throws_ok(
  $$update public.shipment_milestones set due_on = '2027-01-01'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Shipping documents received (B/L, invoice, packing list)'$$,
  '42501', null, 'the responsible person cannot change milestone details');
select is(tests.affected($q$update public.shipment_milestones set status = 'completed'
  where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'ICUMS declaration lodged'$q$),
  0, 'staff cannot update milestones they are not responsible for');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000003');  -- accountant (view only)
select ok((select count(*) from public.shipment_milestone_events) > 0, 'shipment viewers can read milestone history');
select throws_ok($$update public.shipment_milestone_events set note = 'rewritten'$$, '42501', null,
  'milestone history cannot be edited via the API');
reset role; call tests.clear_claims();
select throws_ok($$update public.shipment_milestone_events set note = 'rewritten'$$, '42501', null,
  'milestone history is append-only even for privileged roles');

-- ===========================================================================
-- 6. Operational status
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000006');  -- import officer
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'in_progress')$$,
  'booked -> in progress');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'on_hold')$$,
  '23514', null, 'putting a shipment on hold requires a note');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'on_hold', 'Awaiting duty payment')$$,
  'in progress -> on hold with a note');
select is((select note from public.shipment_status_events
  where shipment_id = 'd2000000-0000-0000-0000-000000000001' and to_status = 'on_hold'),
  'Awaiting duty payment', 'the note is kept in the status history');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'completed')$$,
  '23514', null, 'on hold cannot jump to completed');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'in_progress')$$,
  'on hold -> in progress');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'completed')$$,
  '23514', null, 'a shipment cannot be completed while required milestones are open');
select lives_ok(
  $$update public.shipment_milestones set status = 'completed'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and is_required and status <> 'completed'$$,
  'officer completes the remaining required milestones');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'completed')$$,
  'with required milestones done, the shipment can be completed (optional ones may stay open)');
select ok((select completed_at is not null from public.shipments where id = 'd2000000-0000-0000-0000-000000000001'),
  'completion time is stamped');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'in_progress')$$,
  '23514', null, 'completed is final');
select throws_ok($$update public.shipments set commodity = 'Edited' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'completed shipments cannot be edited');
select throws_ok(
  $$update public.shipment_milestones set status = 'completed'
     where shipment_id = 'd2000000-0000-0000-0000-000000000001' and name = 'Vessel departed origin'$$,
  '23514', null, 'milestones of a completed shipment are frozen');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000003', 'cancelled')$$,
  '23514', null, 'cancelling requires a note');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000003', 'cancelled', 'Client withdrew')$$,
  'a booking can be cancelled with a note');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000005');  -- export officer
select throws_ok($$select public.change_shipment_status((select id from public.shipments where commodity = 'Tiles'), 'in_progress')$$,
  '42501', null, 'export officer cannot change an import''s status');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 7. Clients: kind, shipping lines, financial credit terms
-- ===========================================================================
select is((select client_kind from public.clients where id = 'c3000000-0000-0000-0000-0000000000a2'),
  'individual', 'clients can be individuals');

call tests.act_as('a2000000-0000-0000-0000-000000000003');  -- accountant
select lives_ok(
  $$insert into public.client_credit_terms (client_id, company_id, payment_terms_days, credit_limit, currency)
    values ('c3000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a2', 30, 50000, 'GHS')$$,
  'accountant can set credit terms');
select is((select payment_terms_days::int from public.client_credit_terms), 30, 'accountant can read credit terms');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000004');  -- operations manager
select is((select count(*)::int from public.client_credit_terms), 0,
  'operations manager cannot see credit terms (financial information)');
select throws_ok(
  $$insert into public.client_credit_terms (client_id, company_id, payment_terms_days)
    values ('c3000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-0000000000a2', 60)$$,
  '42501', null, 'operations manager cannot set credit terms');
select lives_ok(
  $$insert into public.shipping_lines (company_id, name, scac_code) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'CMA CGM', 'CMDU')$$,
  'operations manager can add a shipping line');
select throws_ok(
  $$insert into public.shipping_lines (company_id, name) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'maersk')$$,
  '23505', null, 'shipping line names are unique per company (case-insensitive)');
reset role; call tests.clear_claims();

-- Credit terms are invisible to every operational role.
call tests.act_as('a2000000-0000-0000-0000-000000000006');
select is((select count(*)::int from public.client_credit_terms), 0, 'import officer cannot see credit terms');
reset role; call tests.clear_claims();
call tests.act_as('a2000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.client_credit_terms), 0, 'export officer cannot see credit terms');
reset role; call tests.clear_claims();
call tests.act_as('a2000000-0000-0000-0000-000000000007');
select is((select count(*)::int from public.client_credit_terms), 0, 'documentation officer cannot see credit terms');
reset role; call tests.clear_claims();
call tests.act_as('a2000000-0000-0000-0000-000000000008');
select is((select count(*)::int from public.client_credit_terms), 0, 'operations staff cannot see credit terms');
reset role; call tests.clear_claims();
call tests.act_as('a2000000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.client_credit_terms), 0, 'portal users cannot see credit terms');
reset role; call tests.clear_claims();
call tests.act_as('b2000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.client_credit_terms), 0, 'another company''s admin cannot see credit terms');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 8. Client portal
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000009');  -- portal user for client A1
select is((select count(*)::int from public.shipments), 0, 'portal users cannot read the shipments table directly');
select is((select count(*)::int from public.shipment_milestones), 0, 'portal users cannot read milestones directly');
select is((select count(*)::int from public.portal_list_shipments()), 4,
  'portal list returns the client''s own shipments except cancelled ones');
select is((select count(*)::int from public.portal_list_shipments() where client_id <> 'c3000000-0000-0000-0000-0000000000a1'),
  0, 'portal list never includes other clients');
select ok(
  not exists (select 1 from pg_proc p, unnest(p.proargnames) as a(name)
               where p.proname = 'portal_list_shipments' and a.name in ('internal_notes', 'assigned_to', 'created_by')),
  'portal list does not expose internal staff fields');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, commodity)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Rice')$$,
  '42501', null, 'portal users cannot create bookings');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 9. Audit trail
-- ===========================================================================
select ok((select count(*) from public.audit_logs where action = 'shipments.update'
  and actor_id = 'a2000000-0000-0000-0000-000000000006') > 0, 'shipment edits are audited with the acting user');
select ok((select count(*) from public.audit_logs where action = 'shipment_milestones.update') > 0, 'milestone changes are audited');
select ok((select count(*) from public.audit_logs where action = 'client_credit_terms.insert') > 0, 'credit term changes are audited');

select * from finish();
rollback;
