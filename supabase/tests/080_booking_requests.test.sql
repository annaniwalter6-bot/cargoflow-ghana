-- Phase 5 tests: client booking requests (portal submit / cancel, staff pick up /
-- accept / decline) and shipment stakeholders. Rolled-back transaction.
begin;

create extension if not exists pgtap with schema extensions;
select no_plan();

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
grant execute on procedure tests.act_as(uuid) to authenticated;

create procedure tests.as_postgres()
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
grant execute on procedure tests.as_postgres() to authenticated;

create table tests.ids (k text primary key, id uuid not null);
grant select, insert on tests.ids to authenticated;
create function tests.id(p_key text) returns uuid language sql stable as $$ select id from tests.ids where k = p_key $$;
grant execute on function tests.id(text) to authenticated;

create function tests.affected(p_sql text) returns int
language plpgsql as $f$
declare v int;
begin
  execute p_sql;
  get diagnostics v = row_count;
  return v;
end $f$;

-- Reads as postgres (bypasses RLS) for assertions.
create function tests.req(p_id uuid) returns public.booking_requests
language sql stable security definer as $$ select * from public.booking_requests where id = p_id $$;
create function tests.ship(p_id uuid) returns public.shipments
language sql stable security definer as $$ select * from public.shipments where id = p_id $$;
create function tests.milestones(p_shipment uuid) returns bigint
language sql stable security definer as $$ select count(*) from public.shipment_milestones where shipment_id = p_shipment $$;
create function tests.audit_count(p_id uuid) returns bigint
language sql stable security definer as $$ select count(*) from public.audit_logs where entity_type = 'booking_requests' and entity_id = p_id::text $$;
grant execute on all functions in schema tests to authenticated, anon;

-- Submits an export FCL request for client A1 as the portal user; stores the id under p_key.
create procedure tests.submit(p_key text, p_direction text default 'export')
language plpgsql as $$
declare v uuid;
begin
  call tests.act_as('a5000000-0000-0000-0000-000000000009');
  select id into v from public.portal_submit_booking_request(
    'c5000000-0000-0000-0000-0000000000a1', p_direction, 'fcl', 'Cocoa beans', 'Tema', 'Rotterdam',
    gen_random_uuid(), p_container_size => '40ft', p_container_count => 2);
  insert into tests.ids values (p_key, v);
end $$;
grant execute on procedure tests.submit(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures. Company A5 (one user per role + portal user of client A1); Company B5 admin.
--   ...01 super_admin ...02 managing_director ...03 accountant ...04 operations_manager
--   ...05 export_officer ...06 import_officer ...07 documentation_officer
--   ...08 operations_staff ...09 portal (client A1)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
select v.id::uuid, v.email, 'authenticated', 'authenticated' from (values
  ('a5000000-0000-0000-0000-000000000001', 'sa@a5.test'),
  ('a5000000-0000-0000-0000-000000000002', 'md@a5.test'),
  ('a5000000-0000-0000-0000-000000000003', 'acc@a5.test'),
  ('a5000000-0000-0000-0000-000000000004', 'om@a5.test'),
  ('a5000000-0000-0000-0000-000000000005', 'exp@a5.test'),
  ('a5000000-0000-0000-0000-000000000006', 'imp@a5.test'),
  ('a5000000-0000-0000-0000-000000000007', 'doc@a5.test'),
  ('a5000000-0000-0000-0000-000000000008', 'ops@a5.test'),
  ('a5000000-0000-0000-0000-000000000009', 'portal@a5.test'),
  ('b5000000-0000-0000-0000-000000000001', 'sa@b5.test')
) as v(id, email);

insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'Company A5'),
  ('b0b0b0b0-0000-0000-0000-0000000000b5', 'Company B5');

insert into public.company_members (company_id, user_id, role_id)
select v.company_id::uuid, v.user_id::uuid, r.id
from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000002', 'managing_director'),
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000003', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000004', 'operations_manager'),
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000005', 'export_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000006', 'import_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000007', 'documentation_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000008', 'operations_staff'),
  ('b0b0b0b0-0000-0000-0000-0000000000b5', 'b5000000-0000-0000-0000-000000000001', 'super_admin')
) as v(company_id, user_id, role_key)
join public.roles r on r.key = v.role_key;

insert into public.clients (id, company_id, name, status, client_kind) values
  ('c5000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a5', 'Exporter A1', 'active', 'company'),
  ('c5000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-0000000000a5', 'Importer A2', 'active', 'company'),
  ('c5000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b5', 'Trader B1', 'active', 'company');

insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-0000000000a5', 'c5000000-0000-0000-0000-0000000000a1', 'a5000000-0000-0000-0000-000000000009');

insert into public.shipping_lines (id, company_id, name, scac_code) values
  ('e5000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a5', 'Maersk', 'MAEU'),
  ('e5000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b5', 'MSC', 'MSCU');

-- ===========================================================================
-- 1. Portal: submit
-- ===========================================================================
call tests.act_as('a5000000-0000-0000-0000-000000000009');
create temp table t_sub as
select * from public.portal_submit_booking_request(
  'c5000000-0000-0000-0000-0000000000a1', 'export', 'fcl', '  Cocoa beans  ', 'Tema', 'Rotterdam',
  'f5000000-0000-0000-0000-000000000001', p_container_size => '40ft', p_container_count => 2,
  p_gross_weight_kg => 42000, p_preferred_date => app.today_gh() + 7, p_cargo_address => 'Warehouse 4, Kumasi',
  p_notes => 'Please book the earliest vessel');
insert into tests.ids select 'R1', id from t_sub;

select ok((select request_number from t_sub) ~ '^BR-[0-9]{4}-00001$', 'first request gets BR-YYYY-00001');
select is((tests.req(tests.id('R1'))).status, 'submitted', 'new request is submitted');
select is((tests.req(tests.id('R1'))).commodity, 'Cocoa beans', 'text is trimmed');
select is((tests.req(tests.id('R1'))).submitted_by, 'a5000000-0000-0000-0000-000000000009'::uuid, 'submitted_by is the portal user');
select is((tests.req(tests.id('R1'))).company_id, 'a0a0a0a0-0000-0000-0000-0000000000a5'::uuid, 'company taken from the client');

select is(
  (select id from public.portal_submit_booking_request(
     'c5000000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'Cocoa beans', 'Tema', 'Rotterdam',
     'f5000000-0000-0000-0000-000000000001', p_container_count => 2)),
  tests.id('R1'), 'repeated submission returns the same request (idempotent)');

select throws_ok(
  $$ select * from public.portal_submit_booking_request('c5000000-0000-0000-0000-0000000000a2', 'import', 'fcl',
       'Rice', 'Shanghai', 'Tema', gen_random_uuid(), p_container_count => 1) $$,
  '42501', null, 'cannot request for a client that is not yours');
select throws_ok(
  $$ select * from public.portal_submit_booking_request('c5000000-0000-0000-0000-0000000000b1', 'import', 'fcl',
       'Rice', 'Shanghai', 'Tema', gen_random_uuid(), p_container_count => 1) $$,
  '42501', null, 'cannot request for another company''s client');
select throws_ok(
  $$ select * from public.portal_submit_booking_request('c5000000-0000-0000-0000-0000000000a1', 'export', 'fcl',
       'Cocoa', 'Tema', 'Antwerp', gen_random_uuid(), p_container_count => 1, p_preferred_date => app.today_gh() - 1) $$,
  '23514', null, 'preferred date cannot be in the past');
select throws_ok(
  $$ select * from public.portal_submit_booking_request('c5000000-0000-0000-0000-0000000000a1', 'export', 'fcl',
       'Cocoa', 'Tema', 'Antwerp', gen_random_uuid()) $$,
  '23514', null, 'FCL needs a container count');
select throws_ok(
  $$ select * from public.portal_submit_booking_request('c5000000-0000-0000-0000-0000000000a1', 'export', 'air',
       'Cocoa', 'Tema', 'Antwerp', gen_random_uuid()) $$,
  '23514', null, 'invalid load type is rejected');
select lives_ok(
  $$ select * from public.portal_submit_booking_request('c5000000-0000-0000-0000-0000000000a1', 'import', 'lcl',
       'Spare parts', 'Hamburg', 'Tema', gen_random_uuid(), p_volume_cbm => 3.5) $$,
  'LCL request without containers is accepted');

-- Direct table access is closed to portal users.
select is((select count(*)::int from public.booking_requests), 0, 'portal: no direct read of booking_requests');
select throws_ok(
  $$ insert into public.booking_requests (company_id, client_id, direction, load_type, commodity, port_of_loading, port_of_discharge)
     values ('a0a0a0a0-0000-0000-0000-0000000000a5', 'c5000000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'X', 'Tema', 'Lome') $$,
  '42501', null, 'portal: no direct insert');
select throws_ok(
  $$ select public.pick_up_booking_request(tests.id('R1')) $$,
  'P0002', null, 'portal: cannot pick up (not staff)');
select throws_ok(
  $$ select public.accept_booking_request(tests.id('R1')) $$,
  'P0002', null, 'portal: cannot accept');

select is((select count(*)::int from public.portal_list_booking_requests()), 2, 'portal lists its own requests');
select is((select client_name from public.portal_list_booking_requests() where id = tests.id('R1')), 'Exporter A1', 'list includes the client name');

-- Inactive client cannot request.
call tests.as_postgres();
update public.clients set status = 'inactive' where id = 'c5000000-0000-0000-0000-0000000000a1';
call tests.act_as('a5000000-0000-0000-0000-000000000009');
select throws_ok(
  $$ select * from public.portal_submit_booking_request('c5000000-0000-0000-0000-0000000000a1', 'export', 'fcl',
       'Cocoa', 'Tema', 'Antwerp', gen_random_uuid(), p_container_count => 1) $$,
  '23514', null, 'inactive client cannot request a booking');
call tests.as_postgres();
update public.clients set status = 'active' where id = 'c5000000-0000-0000-0000-0000000000a1';

-- ===========================================================================
-- 2. Staff visibility and permissions
-- ===========================================================================
call tests.act_as('a5000000-0000-0000-0000-000000000008');  -- operations_staff (view only)
select is((select count(*)::int from public.booking_requests), 2, 'operations staff can see the inbox');
select throws_ok($$ select public.pick_up_booking_request(tests.id('R1')) $$, '42501', null, 'operations staff cannot pick up');
select throws_ok(
  $$ update public.booking_requests set status = 'accepted' where id = tests.id('R1') $$,
  '42501', null, 'staff cannot update requests directly');

call tests.act_as('a5000000-0000-0000-0000-000000000003');  -- accountant
select throws_ok($$ select public.decline_booking_request(tests.id('R1'), 'No space') $$, '42501', null, 'accountant cannot decline');

call tests.act_as('a5000000-0000-0000-0000-000000000006');  -- import officer, export request
select throws_ok($$ select public.pick_up_booking_request(tests.id('R1')) $$, '42501', null, 'import officer cannot handle export requests');

call tests.act_as('b5000000-0000-0000-0000-000000000001');  -- other company
select is((select count(*)::int from public.booking_requests), 0, 'other company sees no requests');
select throws_ok($$ select public.pick_up_booking_request(tests.id('R1')) $$, 'P0002', null, 'other company cannot pick up');

call tests.act_as('a5000000-0000-0000-0000-000000000009');  -- portal: staff RPC on own request
select is((select count(*)::int from public.portal_list_booking_requests() where id = tests.id('R1')), 1, 'still visible to its client');

-- ===========================================================================
-- 3. Pick up, cancel, accept, decline
-- ===========================================================================
call tests.act_as('a5000000-0000-0000-0000-000000000005');  -- export officer
select lives_ok($$ select public.pick_up_booking_request(tests.id('R1')) $$, 'export officer picks up an export request');
select is((tests.req(tests.id('R1'))).status, 'in_review', 'picked-up request is in review');
select is((tests.req(tests.id('R1'))).handled_by, 'a5000000-0000-0000-0000-000000000005'::uuid, 'handled_by is the picker');

select throws_ok(
  $$ select public.accept_booking_request(tests.id('R1'), 'MAEU123', 'e5000000-0000-0000-0000-0000000000b1') $$,
  '23514', null, 'cannot accept with another company''s shipping line');

create temp table t_ship (id uuid);
grant all on t_ship to authenticated;
insert into t_ship select public.accept_booking_request(tests.id('R1'), ' MAEU123456 ', 'e5000000-0000-0000-0000-0000000000a1');
insert into tests.ids select 'S1', id from t_ship;

select is((tests.req(tests.id('R1'))).status, 'accepted', 'request accepted');
select is((tests.req(tests.id('R1'))).shipment_id, tests.id('S1'), 'request is linked to the new shipment');
select is((tests.req(tests.id('R1'))).decided_by, 'a5000000-0000-0000-0000-000000000005'::uuid, 'decided_by recorded');
select is((tests.ship(tests.id('S1'))).status, 'booked', 'case opens in status booked');
select ok((tests.ship(tests.id('S1'))).reference ~ '^CFG-EXP-[0-9]{4}-[0-9]{5}$', 'case gets a CFG export reference');
select is((tests.ship(tests.id('S1'))).client_id, 'c5000000-0000-0000-0000-0000000000a1'::uuid, 'case is for the requesting client');
select is((tests.ship(tests.id('S1'))).booking_reference, 'MAEU123456', 'shipping line booking number recorded (trimmed)');
select is((tests.ship(tests.id('S1'))).shipping_line_id, 'e5000000-0000-0000-0000-0000000000a1'::uuid, 'shipping line recorded');
select is((tests.ship(tests.id('S1'))).assigned_to, 'a5000000-0000-0000-0000-000000000005'::uuid, 'case assigned to the handler');
select is((tests.ship(tests.id('S1'))).created_by, 'a5000000-0000-0000-0000-000000000005'::uuid, 'case created_by is the accepting staff member');
select is((tests.ship(tests.id('S1'))).shipment_date, (tests.req(tests.id('R1'))).preferred_date, 'preferred date copied');
select is((tests.ship(tests.id('S1'))).gross_weight_kg, 42000.000, 'weight copied');
select ok(tests.milestones(tests.id('S1')) > 0, 'export milestones created on the case');

select throws_ok($$ select public.accept_booking_request(tests.id('R1')) $$, '23514', null, 'cannot accept twice');
select throws_ok($$ select public.decline_booking_request(tests.id('R1'), 'Changed mind') $$, '23514', null, 'cannot decline an accepted request');

call tests.act_as('a5000000-0000-0000-0000-000000000009');
select throws_ok($$ select public.portal_cancel_booking_request(tests.id('R1')) $$, '23514', null, 'client cannot cancel an accepted request');
select is((select shipment_reference from public.portal_list_booking_requests() where id = tests.id('R1')),
          (tests.ship(tests.id('S1'))).reference, 'portal shows the shipment reference once accepted');
select is((select count(*)::int from public.portal_list_shipments() where id = tests.id('S1')), 1, 'the new case appears in the client''s shipments');

-- Cancel by client
call tests.submit('R2');
select lives_ok($$ select public.portal_cancel_booking_request(tests.id('R2')) $$, 'client cancels a submitted request');
select is((tests.req(tests.id('R2'))).status, 'cancelled', 'request cancelled');
call tests.act_as('a5000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.pick_up_booking_request(tests.id('R2')) $$, '23514', null, 'cancelled request cannot be picked up');

call tests.submit('R3');
call tests.act_as('a5000000-0000-0000-0000-000000000004');
select lives_ok($$ select public.pick_up_booking_request(tests.id('R3')) $$, 'operations manager picks up');

-- Decline
select throws_ok($$ select public.decline_booking_request(tests.id('R3'), ' x ') $$, '23514', null, 'decline needs a reason');
select lives_ok($$ select public.decline_booking_request(tests.id('R3'), 'No vessel space this month') $$, 'operations manager declines with a reason');
select is((tests.req(tests.id('R3'))).status, 'declined', 'request declined');
call tests.act_as('a5000000-0000-0000-0000-000000000009');
select is((select decline_reason from public.portal_list_booking_requests() where id = tests.id('R3')),
          'No vessel space this month', 'client sees the decline reason');

-- Import request accepted by import officer, without booking details; assigned to the caller.
call tests.submit('R4', 'import');
call tests.act_as('a5000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.accept_booking_request(tests.id('R4')) $$, '42501', null, 'export officer cannot accept an import request');
call tests.act_as('a5000000-0000-0000-0000-000000000006');
truncate t_ship;
insert into t_ship select public.accept_booking_request(tests.id('R4'));
select ok((tests.ship((select id from t_ship))).reference ~ '^CFG-IMP-', 'import request opens an import case');
select is((tests.ship((select id from t_ship))).assigned_to, 'a5000000-0000-0000-0000-000000000006'::uuid, 'unpicked request is assigned to the accepting officer');

-- Staff get nothing from the portal list; audit trail exists.
select is((select count(*)::int from public.portal_list_booking_requests()), 0, 'staff: portal list is empty');
call tests.as_postgres();
select ok(tests.audit_count(tests.id('R1')) >= 3, 'request submit / pick up / accept are audited');

-- Number sequence continues per company.
select is((tests.req(tests.id('R4'))).request_number, 'BR-' || extract(year from now() at time zone 'Africa/Accra')::int || '-00005',
          'numbers are sequential per company (gap-free)');

-- ===========================================================================
-- 4. Shipment stakeholders
-- ===========================================================================
call tests.act_as('a5000000-0000-0000-0000-000000000005');  -- export officer on export case
select lives_ok(
  $$ insert into public.shipment_parties (company_id, shipment_id, role, name, phone, email)
     values ('a0a0a0a0-0000-0000-0000-0000000000a5', tests.id('S1'), 'haulier', 'Kofi Haulage', '+233 20 000 0000', 'ops@kofi.example') $$,
  'export officer adds a stakeholder');
select is((select created_by from public.shipment_parties where name = 'Kofi Haulage'), 'a5000000-0000-0000-0000-000000000005'::uuid, 'created_by set');
select throws_ok(
  $$ insert into public.shipment_parties (company_id, shipment_id, role, name, email)
     values ('a0a0a0a0-0000-0000-0000-0000000000a5', tests.id('S1'), 'depot', 'Depot', 'not-an-email') $$,
  '23514', null, 'invalid email rejected');
select throws_ok(
  $$ insert into public.shipment_parties (company_id, shipment_id, role, name)
     values ('a0a0a0a0-0000-0000-0000-0000000000a5', tests.id('S1'), 'boss', 'X Ltd') $$,
  '23514', null, 'invalid role rejected');

call tests.act_as('a5000000-0000-0000-0000-000000000006');  -- import officer on export case
select throws_ok(
  $$ insert into public.shipment_parties (company_id, shipment_id, role, name)
     values ('a0a0a0a0-0000-0000-0000-0000000000a5', tests.id('S1'), 'consignee', 'Rotterdam Foods') $$,
  '42501', null, 'import officer cannot add stakeholders to an export case');
select is(tests.affected($$ update public.shipment_parties set name = 'Hijack' $$), 0, 'import officer cannot edit export stakeholders');

call tests.act_as('a5000000-0000-0000-0000-000000000008');  -- operations staff: read only
select is((select count(*)::int from public.shipment_parties), 1, 'operations staff can see stakeholders');

call tests.act_as('a5000000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.shipment_parties), 0, 'portal cannot see stakeholders');

call tests.act_as('b5000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.shipment_parties), 0, 'other company cannot see stakeholders');

-- Cancelled case is locked.
call tests.act_as('a5000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.change_shipment_status(tests.id('S1'), 'cancelled', 'Client withdrew') $$, 'case cancelled');
select throws_ok(
  $$ insert into public.shipment_parties (company_id, shipment_id, role, name)
     values ('a0a0a0a0-0000-0000-0000-0000000000a5', tests.id('S1'), 'consignee', 'Late Ltd') $$,
  '23514', null, 'cannot add stakeholders to a cancelled case');

select * from finish();
rollback;
