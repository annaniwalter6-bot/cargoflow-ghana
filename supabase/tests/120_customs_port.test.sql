-- Customs & Port: declarations, permits, release dates, the overview view,
-- permissions (documentation officers manage; all staff view) and tenancy. Rolled back.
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
create function tests.decl(p_id uuid) returns public.customs_declarations language sql stable security definer as $$
  select * from public.customs_declarations where id = p_id $$;
create function tests.permit(p_id uuid) returns public.shipment_permits language sql stable security definer as $$
  select * from public.shipment_permits where id = p_id $$;
create function tests.audit(p_table text) returns bigint language sql stable security definer as $$
  select count(*) from public.audit_logs where entity_type = p_table $$;
grant execute on all functions in schema tests to authenticated;

-- Company A8: doc officer ...01, ops manager ...02, ops staff ...03, accountant ...04, MD ...05, portal ...09. Company B8 admin.
insert into auth.users (id, email, aud, role) values
  ('a8000000-0000-0000-0000-000000000001', 'doc@a8.test', 'authenticated', 'authenticated'),
  ('a8000000-0000-0000-0000-000000000002', 'om@a8.test', 'authenticated', 'authenticated'),
  ('a8000000-0000-0000-0000-000000000003', 'ops@a8.test', 'authenticated', 'authenticated'),
  ('a8000000-0000-0000-0000-000000000004', 'acc@a8.test', 'authenticated', 'authenticated'),
  ('a8000000-0000-0000-0000-000000000005', 'md@a8.test', 'authenticated', 'authenticated'),
  ('a8000000-0000-0000-0000-000000000009', 'portal@a8.test', 'authenticated', 'authenticated'),
  ('b8000000-0000-0000-0000-000000000001', 'sa@b8.test', 'authenticated', 'authenticated');
insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-0000000000a8', 'Company A8'),
  ('b0b0b0b0-0000-0000-0000-0000000000b8', 'Company B8');
insert into public.company_members (company_id, user_id, role_id)
select v.c::uuid, v.u::uuid, r.id from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a8', 'a8000000-0000-0000-0000-000000000001', 'documentation_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a8', 'a8000000-0000-0000-0000-000000000002', 'operations_manager'),
  ('a0a0a0a0-0000-0000-0000-0000000000a8', 'a8000000-0000-0000-0000-000000000003', 'operations_staff'),
  ('a0a0a0a0-0000-0000-0000-0000000000a8', 'a8000000-0000-0000-0000-000000000004', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-0000000000a8', 'a8000000-0000-0000-0000-000000000005', 'managing_director'),
  ('b0b0b0b0-0000-0000-0000-0000000000b8', 'b8000000-0000-0000-0000-000000000001', 'super_admin')
) v(c, u, k) join public.roles r on r.key = v.k;
insert into public.clients (id, company_id, name) values
  ('c8000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a8', 'Client A8');
insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-0000000000a8', 'c8000000-0000-0000-0000-0000000000a1', 'a8000000-0000-0000-0000-000000000009');
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity) values
  ('58000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a8', 'c8000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Frozen fish'),
  ('58000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-0000000000a8', 'c8000000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'Cocoa beans');

-- ===========================================================================
-- 1. Permissions catalogue
-- ===========================================================================
select results_eq($$ select r.key::text from public.roles r join public.role_permissions rp on rp.role_id = r.id
                     where rp.permission_key = 'compliance.manage' order by r.key $$,
  $$ values ('documentation_officer'::text), ('managing_director'), ('super_admin') $$,
  'only documentation officers, managing directors and super admins manage customs records');
select is((select count(*)::int from public.roles r where not r.is_client and not exists (
  select 1 from public.role_permissions rp where rp.role_id = r.id and rp.permission_key = 'compliance.view')), 0,
  'every staff role can view customs & port');
select is((select is_financial from public.permissions where key = 'compliance.manage'), false, 'compliance is not a financial permission');
select is((select count(*)::int from information_schema.columns where table_schema = 'public'
  and table_name in ('customs_declarations', 'shipment_permits', 'shipment_clearance')
  and (column_name ~ '(amount|duty_amount|charge_amount|value|total)$' or data_type = 'numeric')), 0,
  'no money columns in customs & port tables');

-- ===========================================================================
-- 2. Declarations
-- ===========================================================================
call tests.act_as('a8000000-0000-0000-0000-000000000002');
select throws_ok($$ insert into public.customs_declarations (company_id, shipment_id, declaration_type)
  values ('a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a1', 'import') $$,
  '42501', null, 'operations manager cannot record declarations (owner decision)');

call tests.act_as('a8000000-0000-0000-0000-000000000001');
create temp table d1 as select 'x'::text k;
select lives_ok($$ insert into public.customs_declarations (id, company_id, shipment_id, declaration_type)
  values ('d8000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a1', 'import') $$,
  'documentation officer creates a draft declaration');
select is((tests.decl('d8000000-0000-0000-0000-000000000001')).created_by, 'a8000000-0000-0000-0000-000000000001'::uuid, 'created_by set by the database');
select throws_ok($$ update public.customs_declarations set status = 'lodged' where id = 'd8000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'lodging needs the ICUMS number');
select lives_ok($$ update public.customs_declarations set status = 'lodged', declaration_number = ' 40126001234 '
  where id = 'd8000000-0000-0000-0000-000000000001' $$, 'declaration lodged with its number');
select is((tests.decl('d8000000-0000-0000-0000-000000000001')).declaration_number, '40126001234', 'number trimmed');
select is((tests.decl('d8000000-0000-0000-0000-000000000001')).lodged_on, app.today_gh(), 'lodged date recorded');
select throws_ok($$ update public.customs_declarations set status = 'query' where id = 'd8000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a query needs details');
select lives_ok($$ update public.customs_declarations set status = 'query', query_details = 'HS code to confirm'
  where id = 'd8000000-0000-0000-0000-000000000001' $$, 'query recorded with details');
select is((select stage from public.shipment_compliance('a0a0a0a0-0000-0000-0000-0000000000a8') where shipment_id = '58000000-0000-0000-0000-0000000000a1'), 'action_needed',
  'overview shows the query as action needed');
select lives_ok($$ update public.customs_declarations set status = 'released', released_on = '2026-12-08'
  where id = 'd8000000-0000-0000-0000-000000000001' $$, 'declaration released');
select is((tests.decl('d8000000-0000-0000-0000-000000000001')).duty_paid_on, app.today_gh(), 'duty paid date filled for an import');
select is((tests.decl('d8000000-0000-0000-0000-000000000001')).released_on, '2026-12-08'::date, 'given release date kept');
select is((select stage from public.shipment_compliance('a0a0a0a0-0000-0000-0000-0000000000a8') where shipment_id = '58000000-0000-0000-0000-0000000000a1'), 'customs_released',
  'overview: customs released');
select throws_ok($$ insert into public.customs_declarations (company_id, shipment_id, declaration_type, declaration_number, status)
  values ('a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a2', 'export', '40126001234', 'lodged') $$,
  '23505', null, 'declaration numbers are unique within the company');
select is(tests.audit('customs_declarations') > 0, true, 'declaration changes are audited');

-- ===========================================================================
-- 3. Permits
-- ===========================================================================
select throws_ok($$ insert into public.shipment_permits (company_id, shipment_id, permit_type)
  values ('a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a2', 'other') $$,
  '23514', null, '"other" permits need a description');
select lives_ok($$ insert into public.shipment_permits (id, company_id, shipment_id, permit_type, issuing_agency)
  values ('e8000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a2', 'cocobod', 'Ghana Cocoa Board') $$,
  'COCOBOD permit required on the export');
select is((select permits_pending from public.shipment_compliance('a0a0a0a0-0000-0000-0000-0000000000a8') where shipment_id = '58000000-0000-0000-0000-0000000000a2'), 1, 'pending permit counted');
select lives_ok($$ update public.shipment_permits set status = 'approved', permit_number = 'CB-2026-77', expires_on = app.today_gh() + 20
  where id = 'e8000000-0000-0000-0000-000000000001' $$, 'permit approved');
select is((tests.permit('e8000000-0000-0000-0000-000000000001')).issued_on, app.today_gh(), 'issue date recorded');
select is((select next_expiry from public.shipment_compliance('a0a0a0a0-0000-0000-0000-0000000000a8') where shipment_id = '58000000-0000-0000-0000-0000000000a2'),
  app.today_gh() + 20, 'next expiry shown');
select throws_ok($$ update public.shipment_permits set expires_on = issued_on - 1 where id = 'e8000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'expiry cannot be before issue');

-- ===========================================================================
-- 4. Release dates
-- ===========================================================================
select lives_ok($$ insert into public.shipment_clearance (company_id, shipment_id, terminal_released_on, gate_out_on)
  values ('a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a1', '2026-12-09', null) $$,
  'release dates recorded');
select is((select stage from public.shipment_compliance('a0a0a0a0-0000-0000-0000-0000000000a8') where shipment_id = '58000000-0000-0000-0000-0000000000a1'), 'port_released',
  'overview: released by the terminal');
select lives_ok($$ update public.shipment_clearance set gate_out_on = '2026-12-10' where shipment_id = '58000000-0000-0000-0000-0000000000a1' $$,
  'gate out recorded');
select is((select stage from public.shipment_compliance('a0a0a0a0-0000-0000-0000-0000000000a8') where shipment_id = '58000000-0000-0000-0000-0000000000a1'), 'gated_out', 'overview: gated out');
select throws_ok($$ insert into public.shipment_clearance (company_id, shipment_id) values
  ('a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a1') $$, '23505', null, 'one release record per shipment');

-- ===========================================================================
-- 5. Who sees what
-- ===========================================================================
call tests.act_as('a8000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.customs_declarations), 1, 'operations staff can view declarations');
select is((select count(*)::int from public.shipment_compliance('a0a0a0a0-0000-0000-0000-0000000000a8') where declaration_number is not null), 1, 'operations staff see the overview');
update public.shipment_permits set status = 'expired';
select is((tests.permit('e8000000-0000-0000-0000-000000000001')).status, 'approved', 'operations staff cannot change permits (RLS: nothing updated)');
call tests.act_as('a8000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.shipment_permits), 1, 'accountant can view permits');
call tests.act_as('a8000000-0000-0000-0000-000000000005');
select lives_ok($$ update public.shipment_permits set notes = 'Checked by MD' where id = 'e8000000-0000-0000-0000-000000000001' $$,
  'managing director can update permits');
call tests.act_as('a8000000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.customs_declarations), 0, 'portal users see no declarations');
select is((select count(*)::int from public.shipment_clearance), 0, 'portal users see no release records');
call tests.act_as('b8000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.shipment_permits), 0, 'other companies see nothing');
select throws_ok($$ insert into public.shipment_permits (company_id, shipment_id, permit_type)
  values ('a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a2', 'fda') $$,
  '42501', null, 'cannot add permits to another company');
select throws_ok($$ insert into public.shipment_permits (company_id, shipment_id, permit_type)
  values ('b0b0b0b0-0000-0000-0000-0000000000b8', '58000000-0000-0000-0000-0000000000a2', 'fda') $$,
  '23503', null, 'cannot attach a permit to another company''s shipment');

-- ===========================================================================
-- 6. Cancelled cases are frozen; documents must belong to the shipment
-- ===========================================================================
call tests.as_postgres();
insert into public.shipment_documents (id, company_id, shipment_id, document_type, title, storage_path, file_name, content_type, size_bytes)
values ('f8000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-0000000000a8', '58000000-0000-0000-0000-0000000000a1', 'permit',
        'FDA permit', 'a0a0a0a0-0000-0000-0000-0000000000a8/58000000-0000-0000-0000-0000000000a1/x-fda.pdf', 'fda.pdf', 'application/pdf', 100);
call tests.act_as('a8000000-0000-0000-0000-000000000001');
select throws_ok($$ update public.shipment_permits set document_id = 'f8000000-0000-0000-0000-000000000001'
  where id = 'e8000000-0000-0000-0000-000000000001' $$, '23514', null, 'permit document must be on the same shipment');
call tests.as_postgres();
select set_config('app.status_note', 'Client cancelled', true);
update public.shipments set status = 'cancelled' where id = '58000000-0000-0000-0000-0000000000a2';
call tests.act_as('a8000000-0000-0000-0000-000000000001');
select throws_ok($$ update public.shipment_permits set notes = 'late' where id = 'e8000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'cancelled case: permits frozen');

select * from finish();
rollback;
