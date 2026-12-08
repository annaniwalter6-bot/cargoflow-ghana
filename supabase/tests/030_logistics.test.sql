-- Phase 2 tests (B): containers, movements, free time/demurrage/detention, vessel schedules,
-- CSV import, tasks, documents & storage. Rolled-back transaction.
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
-- 1. Container master and validation
-- ===========================================================================
select ok(app.is_valid_container_number('CSQU3054383'), 'ISO 6346 reference example is valid');
select ok(not app.is_valid_container_number('CSQU3054384'), 'a wrong check digit is rejected');
select ok(not app.is_valid_container_number('CSQX3054383'), 'an invalid equipment category is rejected');
select ok(not app.is_valid_container_number('csqu3054383'), 'lower-case input is rejected (normalised by the app)');

call tests.act_as('a2000000-0000-0000-0000-000000000006');  -- import officer
select lives_ok(
  $$insert into public.containers (company_id, container_number, size_type, shipping_line_id)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'MSCU1234566', '40HC', 'e1000000-0000-0000-0000-0000000000a1')$$,
  'a shipment manager can create a container master record');
select throws_ok(
  $$insert into public.containers (company_id, container_number, size_type) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'MSCU1234566', '20GP')$$,
  '23505', null, 'container numbers are unique per company');
select throws_ok(
  $$insert into public.containers (company_id, container_number, size_type) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'MSCU1234567', '20GP')$$,
  '23514', null, 'invalid container numbers are rejected by the database');
select throws_ok(
  $$insert into public.containers (company_id, container_number, size_type) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'MAEU7654320', '50XX')$$,
  '23514', null, 'unknown size/type codes are rejected');
select lives_ok(
  $$insert into public.containers (company_id, container_number, size_type) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'TGHU1000018', '20GP')$$,
  'a second container');

-- Shipment links (multiple containers per shipment)
select lives_ok(
  $$insert into public.shipment_containers (company_id, shipment_id, container_id, seal_number, demurrage_free_days, detention_free_days)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000001', id, 'SEAL-001', 7, 5
      from public.containers where container_number = 'MSCU1234566'$$,
  'import officer links a container to an import with seal and free days');
select lives_ok(
  $$insert into public.shipment_containers (company_id, shipment_id, container_id, seal_number)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000001', id, 'SEAL-002'
      from public.containers where container_number = 'TGHU1000018'$$,
  'a second container on the same shipment');
select is((select count(*)::int from public.shipment_containers where shipment_id = 'd2000000-0000-0000-0000-000000000001'),
  2, 'a shipment can have multiple containers');
select throws_ok(
  $$insert into public.shipment_containers (company_id, shipment_id, container_id)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000001', id
      from public.containers where container_number = 'TGHU1000018'$$,
  '23505', null, 'the same container cannot be linked twice to one shipment');
select throws_ok(
  $$insert into public.shipment_containers (company_id, shipment_id, container_id)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000002', id
      from public.containers where container_number = 'TGHU1000018'$$,
  '42501', null, 'import officer cannot link containers to an export');

-- Movement history
select lives_ok(
  $$insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at, location)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', id, 'd2000000-0000-0000-0000-000000000001', 'loaded', now() - interval '20 days', 'Antwerp'
      from public.containers where container_number = 'MSCU1234566'$$,
  'vessel loading is recorded');
select lives_ok(
  $$insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at, location)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', id, 'd2000000-0000-0000-0000-000000000001', 'discharged', now() - interval '10 days', 'Tema MPS'
      from public.containers where container_number = 'MSCU1234566'$$,
  'discharge is recorded');
select lives_ok(
  $$insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', id, 'd2000000-0000-0000-0000-000000000001', 'loaded', now() - interval '2 days'
      from public.containers where container_number = 'TGHU1000018'$$,
  'second container loaded (still in transit)');
select throws_ok(
  $$insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', id, 'd2000000-0000-0000-0000-000000000003', 'gate_out', now()
      from public.containers where container_number = 'MSCU1234566'$$,
  '23514', null, 'movements must belong to a shipment the container is linked to');
select throws_ok(
  $$insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', id, 'd2000000-0000-0000-0000-000000000001', 'gate_out', now() + interval '5 days'
      from public.containers where container_number = 'MSCU1234566'$$,
  '23514', null, 'movements cannot be dated in the future');
select throws_ok($$update public.container_events set location = 'Elsewhere'$$, '42501', null,
  'movement details cannot be edited');
select throws_ok($$delete from public.container_events$$, '42501', null, 'movements cannot be deleted');
select is(tests.affected($q$update public.container_events set void_reason = 'Entered against wrong container'
  where event_type = 'loaded' and container_id = (select id from public.containers where container_number = 'TGHU1000018')$q$),
  1, 'a wrong movement can be voided with a reason');
select ok((select voided_at is not null and voided_by = 'a2000000-0000-0000-0000-000000000006'
  from public.container_events where void_reason is not null), 'void time and person are stamped');
select throws_ok($$update public.container_events set void_reason = 'again' where void_reason is not null$$,
  '23514', null, 'a voided movement cannot be voided again');
select throws_ok(
  $$delete from public.shipment_containers where container_id = (select id from public.containers where container_number = 'MSCU1234566')$$,
  '23514', null, 'a container with movements cannot be removed from the shipment');
select is(tests.affected($q$delete from public.shipment_containers
  where container_id = (select id from public.containers where container_number = 'TGHU1000018')$q$),
  1, 'a container whose only movement was voided can be removed');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 2. Free time, demurrage and detention (days only)
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000008');  -- operations staff (view only)
select is(
  (select demurrage_free_until from public.shipment_container_tracking where container_number = 'MSCU1234566'),
  ((now() - interval '10 days') at time zone 'Africa/Accra')::date + 6,
  'demurrage free time runs from discharge (day 1) for the free days');
select is((select demurrage_state from public.shipment_container_tracking where container_number = 'MSCU1234566'),
  'overdue', 'container still in port after free time is overdue');
select is((select demurrage_days from public.shipment_container_tracking where container_number = 'MSCU1234566'),
  4, 'days beyond free time are counted');
select is((select detention_state from public.shipment_container_tracking where container_number = 'MSCU1234566'),
  'not_tracked', 'detention starts only at gate-out');
select is((select last_event from public.shipment_container_tracking where container_number = 'MSCU1234566'),
  'discharged', 'latest movement is shown');
select ok(not exists (select 1 from public.shipment_container_tracking where demurrage_days is not null and demurrage_days < 0),
  'days over are never negative');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000006');
select lives_ok(
  $$insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', id, 'd2000000-0000-0000-0000-000000000001', 'gate_out', now() - interval '2 days'
      from public.containers where container_number = 'MSCU1234566'$$,
  'gate-out is recorded');
select is((select demurrage_state || '/' || demurrage_days from public.shipment_container_tracking where container_number = 'MSCU1234566'),
  'closed_late/2', 'demurrage closes at gate-out with the days over frozen');
select is((select detention_state from public.shipment_container_tracking where container_number = 'MSCU1234566'),
  'due_soon', 'detention free time (5 days from gate-out) is due soon');
reset role; call tests.clear_claims();

call tests.act_as('b2000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.shipment_container_tracking), 0, 'another company sees no tracking rows');
select is((select count(*)::int from public.containers), 0, 'another company sees no containers');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.container_events), 0, 'portal users cannot read container movements');
select is((select container_count::int from public.portal_list_shipments() where id = 'd2000000-0000-0000-0000-000000000001'),
  1, 'portal list shows the container count');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 3. Vessel schedules
-- ===========================================================================
select ok(app.is_valid_imo_number('9074729'), 'valid IMO number accepted');
select ok(not app.is_valid_imo_number('9074728'), 'IMO check digit enforced');

call tests.act_as('a2000000-0000-0000-0000-000000000005');  -- export officer (vessels.manage)
select lives_ok(
  $$insert into public.vessel_schedules (company_id, vessel_name, imo_number, voyage_number, port, terminal, eta, etd, shipping_line_id)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Maersk Tema', '9074729', '612W', 'Tema', 'MPS Terminal 3',
      now() + interval '3 days', now() + interval '4 days', 'e1000000-0000-0000-0000-0000000000a1')$$,
  'manual schedule entry');
select throws_ok(
  $$insert into public.vessel_schedules (company_id, vessel_name, imo_number, voyage_number, port)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Bad IMO', '1234568', '1', 'Tema')$$,
  '23514', null, 'invalid IMO numbers are rejected');
select throws_ok(
  $$insert into public.vessel_schedules (company_id, vessel_name, voyage_number, port, eta, etd)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Backwards', '1', 'Tema', now(), now() - interval '1 day')$$,
  '23514', null, 'ETD cannot be before ETA');
select is((select vessel_name from public.vessel_schedules where voyage_number = '612W'), 'MAERSK TEMA',
  'vessel names are normalised to upper case');
select lives_ok(
  $$update public.vessel_schedules set eta = eta + interval '1 day', etd = etd + interval '1 day', last_verified_at = now()
     where voyage_number = '612W'$$,
  'schedule update');
select is((select count(*)::int from public.vessel_schedule_changes c join public.vessel_schedules v on v.id = c.schedule_id
  where v.voyage_number = '612W'), 2, 'creation and update are in the change history');
select ok((select changed_fields ? 'eta' and changed_fields ? 'etd' and not changed_fields ? 'port'
  from public.vessel_schedule_changes where change_type = 'updated'), 'the history records exactly the changed fields');
select throws_ok($$update public.vessel_schedule_changes set source = 'x'$$, '42501', null, 'change history is read-only');
select is(
  (select inserted || '/' || updated from public.import_vessel_schedules('a0a0a0a0-0000-0000-0000-0000000000a2',
    '[{"vessel_name":"maersk tema","voyage_number":"612w","port":"Tema","ata":"2026-12-07T06:00:00Z"},
      {"vessel_name":"MSC Accra","voyage_number":"24E","port":"Takoradi","eta":"2026-12-20T08:00:00Z","shipping_line":"MSC"}]'::jsonb)),
  '1/1', 'CSV import upserts by vessel + voyage + port (case-insensitive)');
select is((select source from public.vessel_schedules where voyage_number = '612W'), 'csv_import', 'imported rows record their source');
select ok((select last_verified_at is not null from public.vessel_schedules where voyage_number = '24E'), 'imports stamp last verified');
select ok(exists (select 1 from public.shipping_lines where name = 'MSC' and company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2'),
  'unknown shipping lines in an import are created for the company');
select throws_ok(
  $$select * from public.import_vessel_schedules('a0a0a0a0-0000-0000-0000-0000000000a2',
    '[{"vessel_name":"Good Ship","voyage_number":"1","port":"Tema"},{"vessel_name":"Bad","voyage_number":"2","port":"Tema","imo_number":"1234568"}]'::jsonb)$$,
  '23514', null, 'an import with an invalid row is rejected');
select is((select count(*)::int from public.vessel_schedules where vessel_name = 'GOOD SHIP'), 0, 'imports are all-or-nothing');
select lives_ok(
  $$update public.shipments set vessel_schedule_id = (select id from public.vessel_schedules where voyage_number = '612W')
     where id = 'd2000000-0000-0000-0000-000000000002'$$,
  'an export is linked to a vessel schedule');
select is((select vessel_name || ' ' || voyage_number from public.shipments where id = 'd2000000-0000-0000-0000-000000000002'),
  'MAERSK TEMA 612W', 'linking copies the vessel and voyage onto the shipment');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000008');  -- operations staff
select ok((select count(*) from public.vessel_schedules) > 0, 'all staff can view schedules');
select throws_ok(
  $$insert into public.vessel_schedules (company_id, vessel_name, voyage_number, port) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'X Ship', '1', 'Tema')$$,
  '42501', null, 'operations staff cannot enter schedules');
select throws_ok(
  $$select * from public.import_vessel_schedules('a0a0a0a0-0000-0000-0000-0000000000a2', '[{"vessel_name":"X Ship","voyage_number":"1","port":"Tema"}]'::jsonb)$$,
  '42501', null, 'operations staff cannot import schedules');
reset role; call tests.clear_claims();

call tests.act_as('b2000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.vessel_schedules), 0, 'schedules are isolated per company');
select throws_ok(
  $$select * from public.import_vessel_schedules('a0a0a0a0-0000-0000-0000-0000000000a2', '[{"vessel_name":"X Ship","voyage_number":"1","port":"Tema"}]'::jsonb)$$,
  '42501', null, 'another company cannot import into this company');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 4. Tasks
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000004');  -- operations manager (tasks.manage)
select lives_ok(
  $$insert into public.tasks (company_id, title, shipment_id, assigned_to, due_at, priority)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Collect delivery order', 'd2000000-0000-0000-0000-000000000003',
      'a2000000-0000-0000-0000-000000000006', now() - interval '1 day', 'urgent')$$,
  'manager creates and assigns a shipment task');
select lives_ok(
  $$insert into public.tasks (company_id, title, assigned_to, due_at) values ('a0a0a0a0-0000-0000-0000-0000000000a2',
      'Renew port pass', 'a2000000-0000-0000-0000-000000000008', now() + interval '5 days')$$,
  'manager creates a general task');
select throws_ok(
  $$insert into public.tasks (company_id, title, assigned_to) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Bad assignee', 'b2000000-0000-0000-0000-000000000001')$$,
  '23514', null, 'tasks can only be assigned to company members');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000006');  -- import officer (assignee, tasks.view)
select throws_ok(
  $$insert into public.tasks (company_id, title) values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Self task')$$,
  '42501', null, 'officers without tasks.manage cannot create tasks');
select is((select count(*)::int from public.tasks
  where status in ('open', 'in_progress') and due_at < now()), 1, 'overdue tasks can be identified');
select is(tests.affected($q$update public.tasks set status = 'done' where title = 'Collect delivery order'$q$),
  1, 'the assignee can complete their task');
select ok((select completed_at is not null and completed_by = 'a2000000-0000-0000-0000-000000000006'
  from public.tasks where title = 'Collect delivery order'), 'completion time and person are stamped');
select throws_ok($$update public.tasks set due_at = now() + interval '30 days' where title = 'Collect delivery order'$$,
  '42501', null, 'the assignee cannot change the deadline');
select is(tests.affected($q$update public.tasks set status = 'done' where title = 'Renew port pass'$q$),
  0, 'staff cannot complete tasks assigned to someone else');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000003');  -- accountant (no tasks.view)
select is((select count(*)::int from public.tasks), 0, 'roles without tasks.view and no assignments see no tasks');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 5. Shipment documents and storage policies
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000007');  -- documentation officer
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('shipment-documents',
     'a0a0a0a0-0000-0000-0000-0000000000a2/d2000000-0000-0000-0000-000000000002/abc-bl.pdf')$$,
  'documentation officer can upload to the shipment''s folder');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('shipment-documents',
     'b0b0b0b0-0000-0000-0000-0000000000b2/d2000000-0000-0000-0000-0000000000b1/x.pdf')$$,
  '42501', null, 'uploads into another company''s folder are blocked');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('shipment-documents',
     'a0a0a0a0-0000-0000-0000-0000000000a2/d2000000-0000-0000-0000-0000000000b1/x.pdf')$$,
  '42501', null, 'uploads under a shipment of another company are blocked');
select lives_ok(
  $$insert into public.shipment_documents (company_id, shipment_id, milestone_id, document_type, title, storage_path, file_name, content_type, size_bytes)
    select 'a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000002', m.id, 'bill_of_lading', 'Draft B/L',
      'a0a0a0a0-0000-0000-0000-0000000000a2/d2000000-0000-0000-0000-000000000002/abc-bl.pdf', 'bl.pdf', 'application/pdf', 120000
      from public.shipment_milestones m
     where m.shipment_id = 'd2000000-0000-0000-0000-000000000002' and m.name = 'Bill of lading issued'$$,
  'a document is registered against a milestone');
select throws_ok(
  $$insert into public.shipment_documents (company_id, shipment_id, document_type, title, storage_path, file_name, content_type, size_bytes)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000002', 'other', 'Mismatch',
      'a0a0a0a0-0000-0000-0000-0000000000a2/d2000000-0000-0000-0000-000000000001/x.pdf', 'x.pdf', 'application/pdf', 10)$$,
  '23514', null, 'the storage path must match the shipment');
select throws_ok($$update public.shipment_documents set storage_path = 'x'$$, '42501', null, 'the stored file cannot be swapped');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000008');  -- operations staff (documents.view only)
select is((select count(*)::int from public.shipment_documents), 1, 'document viewers can list documents');
select is((select count(*)::int from storage.objects where bucket_id = 'shipment-documents'), 1, 'and read the files');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('shipment-documents',
     'a0a0a0a0-0000-0000-0000-0000000000a2/d2000000-0000-0000-0000-000000000002/y.pdf')$$,
  '42501', null, 'view-only staff cannot upload');
reset role; call tests.clear_claims();

call tests.act_as('b2000000-0000-0000-0000-000000000001');
select is((select count(*)::int from storage.objects where bucket_id = 'shipment-documents'), 0, 'files are isolated per company');
select is((select count(*)::int from public.shipment_documents), 0, 'document records are isolated per company');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000009');
select is((select count(*)::int from storage.objects where bucket_id = 'shipment-documents'), 0, 'portal users cannot read staff documents');
reset role; call tests.clear_claims();

select ok((select not public from storage.buckets where id = 'shipment-documents'), 'the documents bucket is private');

-- ===========================================================================
-- 6. Audit
-- ===========================================================================
select ok((select count(*) from public.audit_logs where action = 'container_events.update') > 0, 'voiding a movement is audited');
select ok((select count(*) from public.audit_logs where action = 'tasks.update') > 0, 'task changes are audited');
select ok((select count(*) from public.audit_logs where action = 'vessel_schedules.update') > 0, 'schedule updates are audited');

select * from finish();
rollback;
