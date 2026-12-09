-- The MPS berthing schedule is shared: one report is applied to every active
-- company; pending companies get it when approved. Rolled back.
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
  perform set_config('role', 'authenticated', true);
end $$;
create procedure tests.as_postgres()
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
grant execute on procedure tests.act_as(uuid), tests.as_postgres() to authenticated;

create function tests.vrow(p_vessel text, p_voy text, p_status text, p_eta text, p_etd text)
returns jsonb language sql immutable as $$
  select jsonb_build_object('vessel_name', p_vessel, 'line_code', 'MAE', 'shipping_line', 'Maersk', 'berth', 'Berth 19',
    'voyage_in', p_voy, 'voyage_out', p_voy || 'X', 'service', 'WAF6', 'eta_ata', p_eta, 'etb_atb', p_eta,
    'booking_cutoff', null, 'gate_closes', null, 'etd', p_etd, 'status', p_status) $$;
create function tests.calls(p_company uuid) returns bigint language sql stable security definer as $$
  select count(*) from public.vessel_schedules where company_id = p_company and source = 'mps_email' $$;
create function tests.sched(p_company uuid, p_vessel text) returns public.vessel_schedules language sql stable security definer as $$
  select * from public.vessel_schedules where company_id = p_company and vessel_name = p_vessel $$;
create function tests.ship(p_id uuid) returns public.shipments language sql stable security definer as $$
  select * from public.shipments where id = p_id $$;
grant execute on all functions in schema tests to authenticated;

-- Companies: A7 and B7 active, C7 pending (signed up), D7 suspended. U7 = platform admin.
insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('a7000000-0000-0000-0000-000000000001', 'ops@a7.test', 'authenticated', 'authenticated', now()),
  ('b7000000-0000-0000-0000-000000000001', 'ops@b7.test', 'authenticated', 'authenticated', now()),
  ('c7000000-0000-0000-0000-000000000001', 'founder@c7.test', 'authenticated', 'authenticated', now()),
  ('f7000000-0000-0000-0000-000000000001', 'owner@platform7.test', 'authenticated', 'authenticated', now());
insert into public.companies (id, name, status) values
  ('a0a0a0a0-0000-0000-0000-0000000000a7', 'Company A7', 'active'),
  ('b0b0b0b0-0000-0000-0000-0000000000b7', 'Company B7', 'active'),
  ('c0c0c0c0-0000-0000-0000-0000000000c7', 'Company C7', 'pending'),
  ('d0d0d0d0-0000-0000-0000-0000000000d7', 'Company D7', 'suspended');
insert into public.company_members (company_id, user_id, role_id)
select v.c::uuid, v.u::uuid, r.id from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a7', 'a7000000-0000-0000-0000-000000000001', 'operations_manager'),
  ('b0b0b0b0-0000-0000-0000-0000000000b7', 'b7000000-0000-0000-0000-000000000001', 'operations_staff'),
  ('c0c0c0c0-0000-0000-0000-0000000000c7', 'c7000000-0000-0000-0000-000000000001', 'super_admin')
) v(c, u, k) join public.roles r on r.key = v.k;
insert into public.platform_admins (user_id) values ('f7000000-0000-0000-0000-000000000001');

-- A7 has an open import shipment already linked to the vessel's port call.
insert into public.clients (id, company_id, name) values
  ('c7000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a7', 'Client A7');
insert into public.vessel_schedules (id, company_id, vessel_name, voyage_number, port, eta, source)
values ('e7000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a7', 'MAERSK ABUJA', '601N', 'Tema',
        '2026-12-10T06:00:00Z', 'manual');
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity, vessel_schedule_id)
values ('57000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a7', 'c7000000-0000-0000-0000-0000000000a1',
        'import', 'fcl', 'Frozen fish', 'e7000000-0000-0000-0000-0000000000a1');

-- ===========================================================================
-- 1. Only the scheduled job may run the shared import or read the reports
-- ===========================================================================
call tests.act_as('a7000000-0000-0000-0000-000000000001');
select throws_ok($$ select app.import_mps_berthing_schedule_all('x', now(), '[]'::jsonb) $$, '42501', null,
  'app users cannot run the shared import');
select throws_ok($$ select app.apply_latest_mps_schedule('a0a0a0a0-0000-0000-0000-0000000000a7') $$, '42501', null,
  'app users cannot apply reports');
select throws_ok($$ select count(*) from public.mps_berthing_reports $$, '42501', null, 'reports table is closed to app users');
call tests.as_postgres();

-- ===========================================================================
-- 2. One report reaches every active company
-- ===========================================================================
create temp table r1 as select app.import_mps_berthing_schedule_all('gmail:m1/T3.pdf', '2026-12-08T17:00:00Z',
  jsonb_build_array(
    tests.vrow('MAERSK ABUJA', '601N', 'Anchorage', '2026-12-09T10:00:00Z', '2026-12-12T10:00:00Z'),
    tests.vrow('MSC ADA', '0042W', 'Estimated', '2026-12-11T08:00:00Z', '2026-12-13T08:00:00Z')),
  '[]'::jsonb, 'T3.pdf', '2026-12-08T17:05:00Z') as res;
select is(((select res from r1) ->> 'companies')::int, 2, 'applied to the two active companies only');
select is(tests.calls('a0a0a0a0-0000-0000-0000-0000000000a7'), 2::bigint, 'company A7 has both port calls');
select is(tests.calls('b0b0b0b0-0000-0000-0000-0000000000b7'), 2::bigint, 'company B7 has both port calls');
select is(tests.calls('c0c0c0c0-0000-0000-0000-0000000000c7'), 0::bigint, 'pending company C7 gets nothing yet');
select is(tests.calls('d0d0d0d0-0000-0000-0000-0000000000d7'), 0::bigint, 'suspended company D7 gets nothing');
select is((tests.sched('b0b0b0b0-0000-0000-0000-0000000000b7', 'MSC ADA')).berthing_status, 'estimated', 'status mapped per company');
select is((tests.ship('57000000-0000-0000-0000-0000000000a1')).ata, '2026-12-09'::date,
  'A7''s linked open shipment follows the vessel (arrived at anchorage)');
select is((select count(*) from public.mps_berthing_reports)::int, 1, 'report stored once');

-- Each company still sees only its own copy.
call tests.act_as('b7000000-0000-0000-0000-000000000001');
select is((select count(*) from public.vessel_schedules)::int, 2, 'B7 staff see their two port calls only');
select is((select count(*) from public.vessel_schedules where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a7')::int, 0,
  'B7 staff cannot see A7''s schedules');
select is((select count(*) from public.schedule_import_runs)::int, 1, 'B7 sees its own import run');
call tests.as_postgres();

-- Same email again: no double import anywhere.
select is((select count(*) from jsonb_array_elements(app.import_mps_berthing_schedule_all('gmail:m1/T3.pdf', '2026-12-08T17:00:00Z',
  '[]'::jsonb) -> 'results') e where (e ->> 'duplicate')::boolean)::int, 2, 'a repeated email is a duplicate for every company');
select is((select count(*) from public.mps_berthing_reports)::int, 1, 'repeated email stored once');

-- ===========================================================================
-- 3. Approval brings the current schedule to the new company
-- ===========================================================================
create temp table r2 as select app.import_mps_berthing_schedule_all('gmail:m2/T3.pdf', '2026-12-09T17:00:00Z',
  jsonb_build_array(
    tests.vrow('MAERSK ABUJA', '601N', 'Alongside', '2026-12-09T10:00:00Z', '2026-12-12T10:00:00Z'),
    tests.vrow('MSC ADA', '0042W', 'Estimated', '2026-12-11T20:00:00Z', '2026-12-13T20:00:00Z'),
    tests.vrow('CMA CGM TEMA', '1AB2C', 'Estimated', '2026-12-14T08:00:00Z', '2026-12-15T08:00:00Z')),
  '[]'::jsonb, 'T3.pdf') as res;
select is(tests.calls('a0a0a0a0-0000-0000-0000-0000000000a7'), 3::bigint, 'A7 updated with the newer report');

call tests.act_as('f7000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.platform_set_company_status('c0c0c0c0-0000-0000-0000-0000000000c7', 'active') $$,
  'platform admin approves C7');
call tests.as_postgres();
select is(tests.calls('c0c0c0c0-0000-0000-0000-0000000000c7'), 3::bigint, 'C7 receives the latest schedule on approval');
select is((tests.sched('c0c0c0c0-0000-0000-0000-0000000000c7', 'MAERSK ABUJA')).berthing_status, 'alongside',
  'C7 gets the latest state, not the older report');
select is((select count(*) from public.schedule_import_runs where company_id = 'c0c0c0c0-0000-0000-0000-0000000000c7')::int, 1,
  'C7 import run recorded');
select is((select count(*) from public.shipping_lines where company_id = 'c0c0c0c0-0000-0000-0000-0000000000c7' and name = 'Maersk')::int, 1,
  'C7 gets its own shipping line record');

call tests.as_postgres();
select is(app.apply_latest_mps_schedule('c0c0c0c0-0000-0000-0000-0000000000c7'), null,
  'applying again does nothing once the company has the latest report');

-- Reactivating a suspended company also catches it up.
call tests.act_as('f7000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.platform_set_company_status('d0d0d0d0-0000-0000-0000-0000000000d7', 'active') $$, 'reactivate D7');
call tests.as_postgres();
select is(tests.calls('d0d0d0d0-0000-0000-0000-0000000000d7'), 3::bigint, 'D7 catches up on reactivation');

-- Reports are append-only.
select throws_ok($$ delete from public.mps_berthing_reports $$, '42501', null, 'reports cannot be deleted');

select * from finish();
rollback;
