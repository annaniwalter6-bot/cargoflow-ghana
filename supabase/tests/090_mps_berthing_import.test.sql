-- MPS berthing schedule (email) import: idempotency, stale reports, status
-- mapping, change history, linked shipments, privileges. Rolled back.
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

-- One vessel row in the shape produced by scripts/mps-berthing.mjs.
create function tests.vrow(p_vessel text, p_voy text, p_status text, p_eta text, p_etb text, p_etd text,
  p_cutoff text default '2026-12-01T05:59:00Z', p_line text default 'Maersk', p_code text default 'MAE')
returns jsonb language sql immutable as $$
  select jsonb_build_object('vessel_name', p_vessel, 'line_code', p_code, 'shipping_line', p_line, 'berth', 'Berth 19',
    'voyage_in', p_voy, 'voyage_out', p_voy || 'X', 'service', 'WAF6', 'eta_ata', p_eta, 'etb_atb', p_etb,
    'booking_cutoff', p_cutoff, 'gate_closes', '2026-12-03T05:59:00Z', 'etd', p_etd, 'status', p_status) $$;
create function tests.sched(p_vessel text) returns public.vessel_schedules language sql stable security definer as $$
  select * from public.vessel_schedules where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a6' and vessel_name = p_vessel $$;
grant execute on all functions in schema tests to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures: company A6 (operations staff, import officer, portal user), company B6.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('a6000000-0000-0000-0000-000000000001', 'ops@a6.test', 'authenticated', 'authenticated'),
  ('a6000000-0000-0000-0000-000000000002', 'imp@a6.test', 'authenticated', 'authenticated'),
  ('a6000000-0000-0000-0000-000000000009', 'portal@a6.test', 'authenticated', 'authenticated'),
  ('b6000000-0000-0000-0000-000000000001', 'sa@b6.test', 'authenticated', 'authenticated');
insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-0000000000a6', 'Company A6'),
  ('b0b0b0b0-0000-0000-0000-0000000000b6', 'Company B6');
insert into public.company_members (company_id, user_id, role_id)
select v.c::uuid, v.u::uuid, r.id from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a6', 'a6000000-0000-0000-0000-000000000001', 'operations_staff'),
  ('a0a0a0a0-0000-0000-0000-0000000000a6', 'a6000000-0000-0000-0000-000000000002', 'import_officer'),
  ('b0b0b0b0-0000-0000-0000-0000000000b6', 'b6000000-0000-0000-0000-000000000001', 'super_admin')
) v(c, u, k) join public.roles r on r.key = v.k;
insert into public.clients (id, company_id, name, status, client_kind) values
  ('c6000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a6', 'Client A6', 'active', 'company');
insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-0000000000a6', 'c6000000-0000-0000-0000-0000000000a1', 'a6000000-0000-0000-0000-000000000009');
insert into public.shipping_lines (id, company_id, name, scac_code) values
  ('e6000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a6', 'Maersk Line', 'MAE');

-- ===========================================================================
-- 1. First report
-- ===========================================================================
create temp table r1 as select app.import_mps_berthing_schedule(
  'a0a0a0a0-0000-0000-0000-0000000000a6', 'gmail:m1/T3 A.pdf', '2026-12-07T15:55:00Z',
  jsonb_build_array(
    tests.vrow('MAERSK CAIRO', '647S', 'ESTIMATED', '2026-12-12T14:00:00Z', '2026-12-13T12:50:00Z', '2026-12-15T00:10:00Z'),
    tests.vrow('MSC ORION', 'FY650R', 'ANCHORAGE', '2026-12-06T21:06:00Z', '2026-12-09T22:00:00Z', '2026-12-12T04:20:00Z', p_line => 'MSC', p_code => 'MSC'),
    tests.vrow('MH PERSEUS', '101W', 'ALONGSIDE', '2026-12-05T13:55:00Z', '2026-12-08T05:18:00Z', '2026-12-09T09:10:00Z', p_line => 'COSCO', p_code => 'COS'),
    tests.vrow('BAD DATES', '1', 'ESTIMATED', '2026-12-12T14:00:00Z', '2026-12-13T12:50:00Z', '2026-12-10T00:00:00Z')),
  '[{"line": 40, "message": "Row layout not recognised"}]'::jsonb, 'T3 BERTHING SCHEDULE 07122026 B.pdf', '2026-12-07T16:04:20Z') as res;

select is((select res ->> 'status' from r1), 'imported', 'first report is imported');
select is((select (res ->> 'inserted')::int from r1), 3, 'three vessel calls created');
select is((select jsonb_array_length(res -> 'issues') from r1), 2, 'parser issue + bad row are reported, not fatal');
select ok((select res -> 'issues' @> '[{"vessel": "BAD DATES"}]' from r1), 'the failing vessel is named');
select is((select count(*)::int from public.vessel_schedules where vessel_name = 'BAD DATES'), 0, 'the invalid row is not saved');

select is((tests.sched('MAERSK CAIRO')).berthing_status, 'estimated', 'estimated status');
select is((tests.sched('MAERSK CAIRO')).eta, '2026-12-12T14:00:00Z'::timestamptz, 'estimated: ETA from ETA/ATA');
select is((tests.sched('MAERSK CAIRO')).etb, '2026-12-13T12:50:00Z'::timestamptz, 'estimated: ETB recorded');
select ok((tests.sched('MAERSK CAIRO')).ata is null, 'estimated: no actual arrival');
select is((tests.sched('MAERSK CAIRO')).booking_cutoff, '2026-12-01T05:59:00Z'::timestamptz, 'booking cut-off recorded');
select is((tests.sched('MAERSK CAIRO')).gate_closes, '2026-12-03T05:59:00Z'::timestamptz, 'gate closing recorded');
select is((tests.sched('MAERSK CAIRO')).port || ' / ' || (tests.sched('MAERSK CAIRO')).terminal, 'Tema / MPS Terminal 3', 'port and terminal');
select is((tests.sched('MAERSK CAIRO')).voyage_number || '/' || (tests.sched('MAERSK CAIRO')).voyage_out, '647S/647SX', 'voyage in/out');
select is((tests.sched('MAERSK CAIRO')).source, 'mps_email', 'source is the MPS email');
select is((tests.sched('MAERSK CAIRO')).shipping_line_id, 'e6000000-0000-0000-0000-0000000000a1'::uuid, 'existing line matched by code');
select is((tests.sched('MSC ORION')).ata, '2026-12-06T21:06:00Z'::timestamptz, 'anchorage: ETA/ATA is the actual arrival');
select is((tests.sched('MH PERSEUS')).atb, '2026-12-08T05:18:00Z'::timestamptz, 'alongside: ETB/ATB is the actual berthing');
select ok((tests.sched('MH PERSEUS')).etb is null, 'alongside on first sight: no estimated berthing invented');
select ok(exists (select 1 from public.shipping_lines where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a6' and name = 'COSCO'),
  'unknown line operator is created by name');

-- ===========================================================================
-- 2. Same email again, stale report, report without print date
-- ===========================================================================
select ok((select (app.import_mps_berthing_schedule('a0a0a0a0-0000-0000-0000-0000000000a6', 'gmail:m1/T3 A.pdf',
  '2026-12-07T15:55:00Z', '[]'::jsonb) ->> 'duplicate')::boolean), 'same email is recognised (idempotent)');
select is((select count(*)::int from public.schedule_import_runs where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a6'), 1,
  'no second run for the same email');

select is(app.import_mps_berthing_schedule('a0a0a0a0-0000-0000-0000-0000000000a6', 'gmail:m0/old.pdf', '2026-12-06T16:00:00Z',
  jsonb_build_array(tests.vrow('MAERSK CAIRO', '647S', 'ESTIMATED', '2026-12-20T14:00:00Z', '2026-12-21T12:50:00Z', '2026-12-22T00:10:00Z')))
  ->> 'status', 'stale', 'an older report is recorded as stale');
select is((tests.sched('MAERSK CAIRO')).eta, '2026-12-12T14:00:00Z'::timestamptz, 'a stale report changes nothing');
select is(app.import_mps_berthing_schedule('a0a0a0a0-0000-0000-0000-0000000000a6', 'gmail:mx/x.pdf', null, '[]'::jsonb) ->> 'status',
  'failed', 'a report without a print date fails safely');

-- ===========================================================================
-- 3. Linked shipments follow the schedule
-- ===========================================================================
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity, vessel_schedule_id, eta) values
  ('d6000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-0000000000a6', 'c6000000-0000-0000-0000-0000000000a1',
   'import', 'fcl', 'Rice', (tests.sched('MAERSK CAIRO')).id, '2026-12-12');
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity, vessel_schedule_id) values
  ('d6000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-0000000000a6', 'c6000000-0000-0000-0000-0000000000a1',
   'export', 'fcl', 'Cocoa', (tests.sched('MAERSK CAIRO')).id);
create temp table hist_before as select count(*) n from public.vessel_schedule_changes
  where schedule_id = (tests.sched('MAERSK CAIRO')).id;

-- Next day: Cairo delayed and now at anchorage; Orion alongside; Perseus unchanged.
create temp table r2 as select app.import_mps_berthing_schedule(
  'a0a0a0a0-0000-0000-0000-0000000000a6', 'gmail:m2/T3 B.pdf', '2026-12-08T16:02:00Z',
  jsonb_build_array(
    tests.vrow('MAERSK CAIRO', '647S', 'ANCHORAGE', '2026-12-13T09:30:00Z', '2026-12-14T08:00:00Z', '2026-12-16T00:10:00Z'),
    tests.vrow('MSC ORION', 'FY650R', 'ALONGSIDE', '2026-12-06T21:06:00Z', '2026-12-09T22:15:00Z', '2026-12-12T04:20:00Z', p_line => 'MSC', p_code => 'MSC'),
    tests.vrow('MH PERSEUS', '101W', 'ALONGSIDE', '2026-12-05T13:55:00Z', '2026-12-08T05:18:00Z', '2026-12-09T09:10:00Z', p_line => 'COSCO', p_code => 'COS')),
  '[]'::jsonb, 'T3 BERTHING SCHEDULE 08122026 B.pdf', '2026-12-08T16:12:55Z') as res;

select is((select res ->> 'status' from r2), 'imported', 'newer report is imported');
select is((select (res ->> 'unchanged')::int from r2), 1, 'unchanged vessel counted as unchanged');
select is((select (res ->> 'shipments_updated')::int from r2), 2, 'both linked shipments updated');
select is((tests.sched('MAERSK CAIRO')).ata, '2026-12-13T09:30:00Z'::timestamptz, 'arrival recorded when at anchorage');
select is((tests.sched('MAERSK CAIRO')).eta, '2026-12-12T14:00:00Z'::timestamptz, 'last estimate kept after arrival');
select is((tests.sched('MSC ORION')).atb, '2026-12-09T22:15:00Z'::timestamptz, 'actual berthing recorded once alongside');
select is((tests.sched('MSC ORION')).etb, '2026-12-09T22:00:00Z'::timestamptz, 'previous estimated berthing kept');
select is((tests.sched('MSC ORION')).berthing_status, 'alongside', 'status moves to alongside');
select is((select eta::text || '|' || ata::text from public.shipments where id = 'd6000000-0000-0000-0000-000000000001'),
  '2026-12-13|2026-12-13', 'import shipment: ETA and arrival follow the vessel');
select is((select etd::text from public.shipments where id = 'd6000000-0000-0000-0000-000000000002'),
  '2026-12-16', 'export shipment: ETD follows the vessel');
select ok((select count(*) from public.vessel_schedule_changes where schedule_id = (tests.sched('MAERSK CAIRO')).id) = (select n from hist_before) + 1,
  'one history entry for the real change');
select is((select count(*)::int from public.vessel_schedule_changes
  where schedule_id = (tests.sched('MH PERSEUS')).id and change_type = 'updated'), 0,
  'a vessel whose times did not change gets no history entry');
select ok((select changed_fields ? 'ata' and changed_fields ? 'etd' and not changed_fields ? 'last_verified_at'
  from public.vessel_schedule_changes where schedule_id = (tests.sched('MAERSK CAIRO')).id and change_type = 'updated'),
  'history lists the changed times, not the verification stamp');

-- Completed shipments are left alone.
select set_config('app.status_note', 'Client withdrew', true);
update public.shipments set status = 'cancelled' where id = 'd6000000-0000-0000-0000-000000000002';
select is((app.import_mps_berthing_schedule('a0a0a0a0-0000-0000-0000-0000000000a6', 'gmail:m3/T3 C.pdf', '2026-12-09T16:00:00Z',
  jsonb_build_array(tests.vrow('MAERSK CAIRO', '647S', 'ALONGSIDE', '2026-12-13T09:30:00Z', '2026-12-14T07:00:00Z', '2026-12-17T00:00:00Z')))
  ->> 'shipments_updated')::int, 0, 'closed shipments do not change (open import already had arrival)');
select is((select etd::text from public.shipments where id = 'd6000000-0000-0000-0000-000000000002'), '2026-12-16', 'cancelled export kept its ETD');

-- ===========================================================================
-- 4. Privileges and visibility
-- ===========================================================================
call tests.act_as('a6000000-0000-0000-0000-000000000002');
select throws_ok($$ select app.import_mps_berthing_schedule('a0a0a0a0-0000-0000-0000-0000000000a6', 'x', now(), '[]'::jsonb) $$,
  '42501', null, 'staff cannot run the import');
call tests.act_as('a6000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.schedule_import_runs), 5, 'vessel viewers see the import log');
select throws_ok($$ update public.schedule_import_runs set status = 'failed' $$, '42501', null, 'import log is read-only');
call tests.act_as('a6000000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.schedule_import_runs), 0, 'portal users do not see the import log');
call tests.act_as('b6000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.schedule_import_runs), 0, 'other companies do not see the import log');
select is((select count(*)::int from public.vessel_schedules where source = 'mps_email'), 0, 'nor the imported schedules');
call tests.as_postgres();
select throws_ok($$ update public.schedule_import_runs set status = 'failed' $$, '42501', null, 'import log is append-only even for the owner');

select * from finish();
rollback;
