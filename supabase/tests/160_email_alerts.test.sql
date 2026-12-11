-- Email alerts: queued by triggers, claimed once with the alerts token,
-- right recipients per alert, opt-out respected, daily digest, and no access
-- without the token. Rolled back.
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
create procedure tests.as_anon()
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'anon', true);
end $$;
create procedure tests.as_postgres()
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
grant execute on procedure tests.act_as(uuid), tests.as_anon(), tests.as_postgres() to authenticated, anon;
create table tests.claims as select * from public.claim_alerts('x') limit 0;
grant all on tests.claims to authenticated, anon;

-- The server's secret (64 hex chars here); only its hash is stored.
insert into app.alert_tokens (name, token_hash)
values ('test', app.token_hash('test-alerts-token-0123456789abcdef0123456789abcdef'));

-- Company A16: super admin ...01, export officer ...02, import officer ...03,
-- documentation officer ...04, accountant ...05, operations staff (field) ...06,
-- export officer with alerts off ...07, portal user ...09.
insert into auth.users (id, email, aud, role) values
  ('a1600000-0000-0000-0000-000000000001', 'sa@a16.test', 'authenticated', 'authenticated'),
  ('a1600000-0000-0000-0000-000000000002', 'exp@a16.test', 'authenticated', 'authenticated'),
  ('a1600000-0000-0000-0000-000000000003', 'imp@a16.test', 'authenticated', 'authenticated'),
  ('a1600000-0000-0000-0000-000000000004', 'doc@a16.test', 'authenticated', 'authenticated'),
  ('a1600000-0000-0000-0000-000000000005', 'acc@a16.test', 'authenticated', 'authenticated'),
  ('a1600000-0000-0000-0000-000000000006', 'field@a16.test', 'authenticated', 'authenticated'),
  ('a1600000-0000-0000-0000-000000000007', 'quiet@a16.test', 'authenticated', 'authenticated'),
  ('a1600000-0000-0000-0000-000000000009', 'client@a16.test', 'authenticated', 'authenticated');
insert into public.companies (id, name) values ('a0a0a0a0-0000-0000-0000-000000000a16', 'Company A16');
insert into public.company_members (company_id, user_id, role_id)
select 'a0a0a0a0-0000-0000-0000-000000000a16', v.u::uuid, r.id from (values
  ('a1600000-0000-0000-0000-000000000001', 'super_admin'),
  ('a1600000-0000-0000-0000-000000000002', 'export_officer'),
  ('a1600000-0000-0000-0000-000000000003', 'import_officer'),
  ('a1600000-0000-0000-0000-000000000004', 'documentation_officer'),
  ('a1600000-0000-0000-0000-000000000005', 'accountant'),
  ('a1600000-0000-0000-0000-000000000006', 'operations_staff'),
  ('a1600000-0000-0000-0000-000000000007', 'export_officer')
) v(u, k) join public.roles r on r.key = v.k;
update public.profiles set email_alerts = false where id = 'a1600000-0000-0000-0000-000000000007';
insert into public.clients (id, company_id, name) values ('c1600000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-000000000a16', 'Asante Cocoa');
insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-000000000a16', 'c1600000-0000-0000-0000-0000000000a1', 'a1600000-0000-0000-0000-000000000009');
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity) values
  ('51600000-0000-0000-0000-0000000000e1', 'a0a0a0a0-0000-0000-0000-000000000a16', 'c1600000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'Cocoa beans');
-- Fixture rows above queued nothing (shipment creation is not an alert).
delete from public.alert_events;

-- ===========================================================================
-- 1. Queued by the app's own actions
-- ===========================================================================
call tests.act_as('a1600000-0000-0000-0000-000000000009');
select lives_ok($$ select public.portal_submit_booking_request('c1600000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'Cashew', 'Tema', 'Antwerp',
  gen_random_uuid(), p_container_size => '40ft', p_container_count => 3) $$, 'client submits a booking request');
call tests.act_as('a1600000-0000-0000-0000-000000000006');
select public.record_depot_container('51600000-0000-0000-0000-0000000000e1', 'MSCU1234566', '40HC', 'SL 1', 'empty_collected', 'Tema depot');
select public.record_depot_container('51600000-0000-0000-0000-0000000000e1', 'MAEU7654320', '20GP', 'SL 2');
call tests.as_postgres();
select is((select count(*)::int from public.alert_events where claimed_at is null), 3, 'one queued event per booking request and per container');

-- ===========================================================================
-- 2. Only the token holder can claim
-- ===========================================================================
call tests.act_as('a1600000-0000-0000-0000-000000000001');
select throws_ok($$ select * from public.claim_alerts('wrong-token-wrong-token-wrong-token') $$, '42501', null, 'a staff member without the token cannot claim alerts');
select throws_ok($$ select * from public.alert_events $$, '42501', null, 'nor read the queue');
call tests.as_anon();
select throws_ok($$ select * from public.daily_alert_digest('') $$, '42501', null, 'an empty token is refused');
insert into tests.claims select * from public.claim_alerts('test-alerts-token-0123456789abcdef0123456789abcdef');
call tests.as_postgres();

select is((select count(*)::int from tests.claims), 2, 'two alerts: the booking request and one depot email for the shipment');
select is((select details ->> 'client_name' from tests.claims where kind = 'booking_request'), 'Asante Cocoa', 'booking alert names the client');
select is((select details ->> 'request_number' from tests.claims where kind = 'booking_request') ~ '^BR-\d{4}-\d{5}$', true, 'and the request number');
select results_eq(
  $$ select r ->> 'email' from tests.claims, jsonb_array_elements(recipients) r where kind = 'booking_request' order by 1 $$,
  $$ values ('exp@a16.test'::text), ('sa@a16.test') $$,
  'export booking requests go to staff who manage exports (not imports, not finance, not someone who switched alerts off)');
select is((select jsonb_array_length(details -> 'containers') from tests.claims where kind = 'depot_container'), 2, 'both depot containers in one email');
select is((select details ->> 'recorded_by' from tests.claims where kind = 'depot_container'), 'field@a16.test', 'saying who recorded them');
select results_eq(
  $$ select r ->> 'email' from tests.claims, jsonb_array_elements(recipients) r where kind = 'depot_container' order by 1 $$,
  $$ values ('doc@a16.test'::text), ('exp@a16.test'), ('imp@a16.test'), ('sa@a16.test') $$,
  'depot alerts go to staff who manage documents');

call tests.as_anon();
select is((select count(*)::int from public.claim_alerts('test-alerts-token-0123456789abcdef0123456789abcdef')), 0, 'each alert is sent only once');
call tests.as_postgres();

-- ===========================================================================
-- 3. Daily digest
-- ===========================================================================
-- MAEU7654320 was picked up empty 10 days ago and has 3 detention-free days.
insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at, location)
select 'a0a0a0a0-0000-0000-0000-000000000a16', id, '51600000-0000-0000-0000-0000000000e1', 'empty_collected', now() - interval '10 days', 'Tema depot'
from public.containers where container_number = 'MAEU7654320' and company_id = 'a0a0a0a0-0000-0000-0000-000000000a16';
update public.shipment_containers set detention_free_days = 3
 where shipment_id = '51600000-0000-0000-0000-0000000000e1'
   and container_id = (select id from public.containers where container_number = 'MAEU7654320' and company_id = 'a0a0a0a0-0000-0000-0000-000000000a16');

call tests.as_anon();
create temp table digest as select * from public.daily_alert_digest('test-alerts-token-0123456789abcdef0123456789abcdef');
call tests.as_postgres();
select results_eq($$ select email from digest order by 1 $$, $$ values ('exp@a16.test'::text), ('sa@a16.test') $$,
  'the digest goes to export managers with alerts on; finance gets nothing when no invoice is due');
select is((select containers -> 0 ->> 'container' from digest where email = 'exp@a16.test'), 'MAEU7654320', 'naming the container');
select is((select containers -> 0 ->> 'state' from digest where email = 'exp@a16.test'), 'overdue', 'past its free time');
select is((select containers -> 0 ->> 'kind' from digest where email = 'exp@a16.test'), 'Detention', 'detention, for an export picked up empty');

-- Opting out
update public.profiles set email_alerts = false where id = 'a1600000-0000-0000-0000-000000000002';
call tests.as_anon();
select is((select count(*)::int from public.daily_alert_digest('test-alerts-token-0123456789abcdef0123456789abcdef') where email = 'exp@a16.test'), 0,
  'switching alerts off stops the digest too');
call tests.as_postgres();

-- A user may change their own preference column only.
call tests.act_as('a1600000-0000-0000-0000-000000000004');
select lives_ok($$ update public.profiles set email_alerts = false where id = 'a1600000-0000-0000-0000-000000000004' $$, 'staff switch their own alerts off');
call tests.as_postgres();
select is((select email_alerts from public.profiles where id = 'a1600000-0000-0000-0000-000000000004'), false, 'saved');

select * from finish();
rollback;
