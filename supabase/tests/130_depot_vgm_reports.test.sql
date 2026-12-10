-- Phase 5 steps 4–8: depot entry (field officers), VGM and shipping-line
-- paperwork, per-shipment financials and the season report. Rolled back.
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
create function tests.vgm(p_id uuid) returns public.container_vgm language sql stable security definer as $$
  select * from public.container_vgm where id = p_id $$;
create function tests.links(p_shipment uuid) returns bigint language sql stable security definer as $$
  select count(*) from public.shipment_containers where shipment_id = p_shipment $$;
create function tests.events(p_shipment uuid, p_type text) returns bigint language sql stable security definer as $$
  select count(*) from public.container_events where shipment_id = p_shipment and event_type = p_type and voided_at is null $$;
create function tests.seal(p_shipment uuid) returns text language sql stable security definer as $$
  select max(seal_number) from public.shipment_containers where shipment_id = p_shipment $$;
create function tests.audit(p_table text) returns bigint language sql stable security definer as $$
  select count(*) from public.audit_logs where entity_type = p_table $$;
create function tests.acct(p_key text) returns uuid language sql stable security definer as $$
  select id from public.ledger_accounts where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a9' and system_key = p_key $$;
grant execute on all functions in schema tests to authenticated;

-- Company A9: super admin ...01, field officer (operations staff) ...02, documentation officer ...03,
-- accountant ...04, import officer ...05, managing director ...06, portal ...09. Company B9 admin.
insert into auth.users (id, email, aud, role) values
  ('a9000000-0000-0000-0000-000000000001', 'sa@a9.test', 'authenticated', 'authenticated'),
  ('a9000000-0000-0000-0000-000000000002', 'field@a9.test', 'authenticated', 'authenticated'),
  ('a9000000-0000-0000-0000-000000000003', 'doc@a9.test', 'authenticated', 'authenticated'),
  ('a9000000-0000-0000-0000-000000000004', 'acc@a9.test', 'authenticated', 'authenticated'),
  ('a9000000-0000-0000-0000-000000000005', 'imp@a9.test', 'authenticated', 'authenticated'),
  ('a9000000-0000-0000-0000-000000000006', 'md@a9.test', 'authenticated', 'authenticated'),
  ('a9000000-0000-0000-0000-000000000009', 'portal@a9.test', 'authenticated', 'authenticated'),
  ('b9000000-0000-0000-0000-000000000001', 'sa@b9.test', 'authenticated', 'authenticated');
insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-0000000000a9', 'Company A9'),
  ('b0b0b0b0-0000-0000-0000-0000000000b9', 'Company B9');
insert into public.company_members (company_id, user_id, role_id)
select v.c::uuid, v.u::uuid, r.id from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a9', 'a9000000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-0000000000a9', 'a9000000-0000-0000-0000-000000000002', 'operations_staff'),
  ('a0a0a0a0-0000-0000-0000-0000000000a9', 'a9000000-0000-0000-0000-000000000003', 'documentation_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a9', 'a9000000-0000-0000-0000-000000000004', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-0000000000a9', 'a9000000-0000-0000-0000-000000000005', 'import_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a9', 'a9000000-0000-0000-0000-000000000006', 'managing_director'),
  ('b0b0b0b0-0000-0000-0000-0000000000b9', 'b9000000-0000-0000-0000-000000000001', 'super_admin')
) v(c, u, k) join public.roles r on r.key = v.k;
insert into public.clients (id, company_id, name) values
  ('c9000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a9', 'Client A9');
insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-0000000000a9', 'c9000000-0000-0000-0000-0000000000a1', 'a9000000-0000-0000-0000-000000000009');
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity) values
  ('59000000-0000-0000-0000-0000000000e1', 'a0a0a0a0-0000-0000-0000-0000000000a9', 'c9000000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'Cocoa beans'),
  ('59000000-0000-0000-0000-0000000000e2', 'a0a0a0a0-0000-0000-0000-0000000000a9', 'c9000000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'Cashew'),
  ('59000000-0000-0000-0000-0000000000f1', 'a0a0a0a0-0000-0000-0000-0000000000a9', 'c9000000-0000-0000-0000-0000000000a1', 'import', 'lcl', 'Spare parts');

-- ===========================================================================
-- 1. Permission catalogue
-- ===========================================================================
select results_eq($$ select r.key::text from public.roles r join public.role_permissions rp on rp.role_id = r.id
                     where rp.permission_key = 'containers.record' order by r.key $$,
  $$ values ('managing_director'::text), ('operations_manager'), ('operations_staff'), ('super_admin') $$,
  'depot entry is held by operations staff (field officers), operations managers, MDs and super admins');
select is((select count(*)::int from public.roles), 9, 'still the nine approved roles');
select is((select is_financial from public.permissions where key = 'containers.record'), false, 'depot entry is not financial');

-- ===========================================================================
-- 2. Depot entry
-- ===========================================================================
call tests.act_as('a9000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', 'MSCU1234566', '40HC') $$,
  '42501', null, 'documentation officer cannot record depot containers');
call tests.act_as('b9000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', 'MSCU1234566', '40HC') $$,
  '42501', null, 'another company cannot record containers on this case');
call tests.act_as('a9000000-0000-0000-0000-000000000009');
select throws_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', 'MSCU1234566', '40HC') $$,
  '42501', null, 'portal users cannot record containers');

call tests.act_as('a9000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', 'MSCU1234567', '40HC') $$,
  '23514', null, 'wrong check digit refused');
select throws_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', 'MSCU1234566', '30XX') $$,
  '23514', null, 'unknown size refused');
select lives_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', ' mscu 123456-6 ', '40HC', 'sl 0099', 'empty_collected', 'Tema depot') $$,
  'field officer records a container with seal and empty pick-up (number normalised)');
select is(tests.links('59000000-0000-0000-0000-0000000000e1'), 1::bigint, 'container linked to the case');
select is(tests.seal('59000000-0000-0000-0000-0000000000e1'), 'SL 0099', 'seal recorded');
select is(tests.events('59000000-0000-0000-0000-0000000000e1', 'empty_collected'), 1::bigint, 'empty pick-up recorded');
select lives_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', 'MSCU1234566', '40HC', 'SL 0100', 'empty_collected') $$,
  'repeating the entry is safe');
select is(tests.links('59000000-0000-0000-0000-0000000000e1'), 1::bigint, 'no duplicate link');
select is(tests.events('59000000-0000-0000-0000-0000000000e1', 'empty_collected'), 1::bigint, 'no duplicate movement');
select is(tests.seal('59000000-0000-0000-0000-0000000000e1'), 'SL 0100', 'seal corrected');
select lives_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e1', 'MAEU7654320', '20GP') $$,
  'second container without a movement');
select is(tests.links('59000000-0000-0000-0000-0000000000e1'), 2::bigint, 'two containers on the case');
select throws_ok($$ insert into public.shipment_containers (company_id, shipment_id, container_id)
  select company_id, '59000000-0000-0000-0000-0000000000e2', id from public.containers where container_number = 'MAEU7654320' $$,
  '42501', null, 'field officers still cannot link containers directly (only through depot entry)');
select is(tests.audit('shipment_containers') >= 2, true, 'depot entries are audited');

call tests.act_as('a9000000-0000-0000-0000-000000000001');
select public.change_shipment_status('59000000-0000-0000-0000-0000000000e2', 'cancelled', 'Client withdrew');
call tests.act_as('a9000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.record_depot_container('59000000-0000-0000-0000-0000000000e2', 'CMAU5550004', '40GP') $$,
  '23514', null, 'closed cases refuse depot entry');

-- ===========================================================================
-- 3. VGM
-- ===========================================================================
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids select 'L1', sc.id from public.shipment_containers sc join public.containers c on c.id = sc.container_id
  where c.container_number = 'MSCU1234566';
insert into ids select 'L2', sc.id from public.shipment_containers sc join public.containers c on c.id = sc.container_id
  where c.container_number = 'MAEU7654320';

-- Field officer records the weighing as a draft.
select lives_ok($$ insert into public.container_vgm (company_id, shipment_container_id, gross_mass_kg, method, weighbridge_ticket, weighed_on)
  values ('a0a0a0a0-0000-0000-0000-0000000000a9', (select v from ids where k = 'L1'), 27450.5, 'method_1', ' WB-778 ', '2026-12-09') $$,
  'field officer records the weighbridge weight');
insert into ids select 'V1', id from public.container_vgm where shipment_container_id = (select v from ids where k = 'L1');
select is((tests.vgm((select v from ids where k = 'V1'))).shipment_id, '59000000-0000-0000-0000-0000000000e1'::uuid, 'shipment filled from the container link');
select is((tests.vgm((select v from ids where k = 'V1'))).weighbridge_ticket, 'WB-778', 'ticket trimmed');
select is((tests.vgm((select v from ids where k = 'V1'))).created_by, 'a9000000-0000-0000-0000-000000000002'::uuid, 'created_by set by the database');
select throws_ok($$ update public.container_vgm set status = 'submitted', signatory_name = 'Ama Mensah' where id = (select v from ids where k = 'V1') $$,
  '42501', null, 'field officers cannot submit the VGM');

call tests.act_as('a9000000-0000-0000-0000-000000000003');
select throws_ok($$ update public.container_vgm set status = 'submitted' where id = (select v from ids where k = 'V1') $$,
  '23514', null, 'submitting needs the signatory');
select lives_ok($$ update public.container_vgm set status = 'submitted', signatory_name = 'Ama Mensah' where id = (select v from ids where k = 'V1') $$,
  'documentation officer submits the VGM');
select is((tests.vgm((select v from ids where k = 'V1'))).submitted_on, app.today_gh(), 'submitted date recorded');
select throws_ok($$ update public.container_vgm set gross_mass_kg = 27000 where id = (select v from ids where k = 'V1') $$,
  '23514', null, 'a submitted weight cannot change silently');
select throws_ok($$ update public.container_vgm set status = 'rejected' where id = (select v from ids where k = 'V1') $$,
  '23514', null, 'a rejection needs the reason');
select lives_ok($$ update public.container_vgm set status = 'accepted' where id = (select v from ids where k = 'V1') $$,
  'shipping line accepted the VGM');
select is((tests.vgm((select v from ids where k = 'V1'))).accepted_on, app.today_gh(), 'accepted date recorded');
select throws_ok($$ insert into public.container_vgm (company_id, shipment_container_id, gross_mass_kg)
  values ('a0a0a0a0-0000-0000-0000-0000000000a9', (select v from ids where k = 'L2'), 70000) $$,
  '23514', null, 'impossible weights refused');
select throws_ok($$ insert into public.container_vgm (company_id, shipment_container_id)
  values ('a0a0a0a0-0000-0000-0000-0000000000a9', (select v from ids where k = 'L1')) $$,
  '23505', null, 'one VGM per container');

call tests.act_as('a9000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.container_vgm), 1, 'accountant can view VGMs');
update public.container_vgm set notes = 'x' where id = (select v from ids where k = 'V1');
select is((tests.vgm((select v from ids where k = 'V1'))).notes, null, 'accountant cannot change VGMs (no row visible for update)');
call tests.act_as('b9000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.container_vgm), 0, 'other companies see no VGMs');
call tests.act_as('a9000000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.container_vgm), 0, 'portal users see no VGMs');
select is(tests.audit('container_vgm') >= 3, true, 'VGM changes are audited');

-- ===========================================================================
-- 4. Shipping-line paperwork
-- ===========================================================================
call tests.act_as('a9000000-0000-0000-0000-000000000002');
select throws_ok($$ insert into public.shipment_documentation (company_id, shipment_id, si_submitted_on)
  values ('a0a0a0a0-0000-0000-0000-0000000000a9', '59000000-0000-0000-0000-0000000000e1', '2026-12-09') $$,
  '42501', null, 'field officers cannot record shipping-line paperwork');
call tests.act_as('a9000000-0000-0000-0000-000000000003');
select lives_ok($$ insert into public.shipment_documentation (company_id, shipment_id, si_submitted_on, si_reference)
  values ('a0a0a0a0-0000-0000-0000-0000000000a9', '59000000-0000-0000-0000-0000000000e1', '2026-12-09', ' SI-4411 ') $$,
  'documentation officer records the shipping instruction');
select throws_ok($$ update public.shipment_documentation set draft_bl_received_on = '2026-12-10', draft_bl_approved_on = '2026-12-08'
  where shipment_id = '59000000-0000-0000-0000-0000000000e1' $$,
  '23514', null, 'draft BL cannot be approved before it is received');
select lives_ok($$ update public.shipment_documentation set draft_bl_received_on = '2026-12-10', draft_bl_approved_on = '2026-12-10',
  bl_release_type = 'telex_release' where shipment_id = '59000000-0000-0000-0000-0000000000e1' $$, 'draft BL approved');
select throws_ok($$ insert into public.shipment_documentation (company_id, shipment_id)
  values ('a0a0a0a0-0000-0000-0000-0000000000a9', '59000000-0000-0000-0000-0000000000e2') $$,
  '23514', null, 'cancelled cases refuse paperwork');
call tests.act_as('b9000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.shipment_documentation), 0, 'other companies see no paperwork');

-- ===========================================================================
-- 5. Per-shipment financials
-- ===========================================================================
call tests.act_as('a9000000-0000-0000-0000-000000000004');
create temp table inv (id uuid);
grant all on inv to authenticated;
with x as (insert into public.invoices (company_id, client_id, currency, shipment_id)
  values ('a0a0a0a0-0000-0000-0000-0000000000a9', 'c9000000-0000-0000-0000-0000000000a1', 'GHS', '59000000-0000-0000-0000-0000000000e1') returning id)
insert into inv select id from x;
insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price)
values ('a0a0a0a0-0000-0000-0000-0000000000a9', (select id from inv), 'service', 'Freight forwarding', 1, 1000);
select public.submit_invoice((select id from inv));
call tests.act_as('a9000000-0000-0000-0000-000000000001');
select public.approve_invoice((select id from inv));
select public.issue_invoice((select id from inv), '2026-12-09', null);
call tests.act_as('a9000000-0000-0000-0000-000000000004');
insert into public.expenses (company_id, category_id, shipment_id, description, amount, incurred_on, paid_from_account_id)
select 'a0a0a0a0-0000-0000-0000-0000000000a9', c.id, '59000000-0000-0000-0000-0000000000e1', 'Haulage', 400, '2026-12-09', tests.acct('cash')
from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a9' and not c.is_disbursement_default limit 1;
insert into public.expenses (company_id, category_id, shipment_id, client_id, is_disbursement, description, amount, incurred_on, paid_from_account_id)
select 'a0a0a0a0-0000-0000-0000-0000000000a9', c.id, '59000000-0000-0000-0000-0000000000e1', 'c9000000-0000-0000-0000-0000000000a1', true, 'Duty for client', 250, '2026-12-09', tests.acct('cash')
from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a9' and c.is_disbursement_default limit 1;

select is((public.shipment_financials('59000000-0000-0000-0000-0000000000e1') ->> 'revenue_base')::numeric, 1000::numeric, 'revenue from the issued invoice');
select is((public.shipment_financials('59000000-0000-0000-0000-0000000000e1') ->> 'cost_base')::numeric, 400::numeric, 'costs exclude disbursements');
select is((public.shipment_financials('59000000-0000-0000-0000-0000000000e1') ->> 'margin_base')::numeric, 600::numeric, 'margin = revenue - costs');
select is((public.shipment_financials('59000000-0000-0000-0000-0000000000e1') ->> 'margin_pct')::numeric, 60.0::numeric, 'margin percentage');
select is((public.shipment_financials('59000000-0000-0000-0000-0000000000e1') ->> 'disbursements_paid_base')::numeric, 250::numeric, 'disbursements shown separately');
select is(jsonb_array_length(public.shipment_financials('59000000-0000-0000-0000-0000000000e1') -> 'expenses'), 2, 'both expenses listed');
select is(jsonb_array_length(public.shipment_financials('59000000-0000-0000-0000-0000000000e1') -> 'invoices'), 1, 'the invoice listed');
call tests.act_as('a9000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.shipment_financials('59000000-0000-0000-0000-0000000000e1') $$,
  '42501', null, 'operational staff cannot see shipment financials');
call tests.act_as('b9000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.shipment_financials('59000000-0000-0000-0000-0000000000e1') $$,
  '42501', null, 'other companies cannot see shipment financials');

-- ===========================================================================
-- 6. Season report
-- ===========================================================================
call tests.act_as('a9000000-0000-0000-0000-000000000006');
create temp table rpt as select public.season_report('a0a0a0a0-0000-0000-0000-0000000000a9', app.today_gh() - 30, app.today_gh()) as r;
select is((select (r -> 'shipments' ->> 'total')::int from rpt), 2, 'cancelled shipments excluded from the total');
select is((select (r -> 'shipments' ->> 'export')::int from rpt), 1, 'exports counted');
select is((select (r -> 'shipments' ->> 'import')::int from rpt), 1, 'imports counted');
select is((select (r -> 'containers' ->> 'count')::int from rpt), 2, 'containers counted');
select is((select (r -> 'containers' ->> 'teu')::int from rpt), 3, 'TEU: a 40HC and a 20GP make 3');
select is((select r -> 'top_clients' -> 0 ->> 'name' from rpt), 'Client A9', 'top client listed');
select is((select (r -> 'shipments' -> 'by_status' ->> 'cancelled')::int from rpt), 1, 'cancelled shown in the status breakdown');
select is((select (public.season_report('a0a0a0a0-0000-0000-0000-0000000000a9', '2020-01-01', '2020-12-31') -> 'shipments' ->> 'total')::int), 0,
  'an empty period has no shipments');
select throws_ok($$ select public.season_report('a0a0a0a0-0000-0000-0000-0000000000a9', '2026-12-31', '2026-01-01') $$,
  '22023', null, 'reversed period refused');
call tests.act_as('a9000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.season_report('a0a0a0a0-0000-0000-0000-0000000000a9', '2026-01-01', '2026-12-31') $$,
  '42501', null, 'operations staff without report access are refused');
call tests.act_as('b9000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.season_report('a0a0a0a0-0000-0000-0000-0000000000a9', '2026-01-01', '2026-12-31') $$,
  '42501', null, 'other companies are refused');

call tests.as_postgres();
select * from finish();
rollback;
