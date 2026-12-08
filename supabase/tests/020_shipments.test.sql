-- Phase 2 security & integrity tests: shipments, status history, containers.
-- Runs inside a rolled-back transaction with synthetic fixtures.
begin;

create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------------------------------------------------------------------------
-- Helpers (same as 010_security; rolled back with the transaction)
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
-- Fixtures (as postgres)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('a2000000-0000-0000-0000-000000000001', 'sa@a2.test',   'authenticated', 'authenticated'),
  ('a2000000-0000-0000-0000-000000000003', 'acc@a2.test',  'authenticated', 'authenticated'),
  ('a2000000-0000-0000-0000-000000000004', 'om@a2.test',   'authenticated', 'authenticated'),
  ('a2000000-0000-0000-0000-000000000005', 'exp@a2.test',  'authenticated', 'authenticated'),
  ('a2000000-0000-0000-0000-000000000006', 'imp@a2.test',  'authenticated', 'authenticated'),
  ('a2000000-0000-0000-0000-000000000007', 'doc@a2.test',  'authenticated', 'authenticated'),
  ('a2000000-0000-0000-0000-000000000008', 'ops@a2.test',  'authenticated', 'authenticated'),
  ('a2000000-0000-0000-0000-000000000009', 'portal@a2.test', 'authenticated', 'authenticated'),
  ('b2000000-0000-0000-0000-000000000001', 'sa@b2.test',   'authenticated', 'authenticated');

insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'Company A2'),
  ('b0b0b0b0-0000-0000-0000-0000000000b2', 'Company B2');

insert into public.company_members (company_id, user_id, role_id)
select v.company_id::uuid, v.user_id::uuid, r.id
from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000003', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000004', 'operations_manager'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000005', 'export_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000006', 'import_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000007', 'documentation_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000008', 'operations_staff'),
  ('b0b0b0b0-0000-0000-0000-0000000000b2', 'b2000000-0000-0000-0000-000000000001', 'super_admin')
) as v(company_id, user_id, role_key)
join public.roles r on r.key = v.role_key;

insert into public.clients (id, company_id, name, status) values
  ('c3000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'Importer A1', 'active'),
  ('c3000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'Exporter A2', 'active'),
  ('c3000000-0000-0000-0000-0000000000a3', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'Dormant A3', 'inactive'),
  ('c3000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b2', 'Trader B1', 'active');

insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'a2000000-0000-0000-0000-000000000009');

-- Shipments created as postgres (no auth.uid()); the trigger assigns references.
insert into public.shipments (id, company_id, client_id, direction, load_type, internal_notes) values
  ('d2000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'staff only'),
  ('d2000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a2', 'export', 'lcl', null),
  ('d2000000-0000-0000-0000-000000000003', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', null),
  ('d2000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b2', 'c3000000-0000-0000-0000-0000000000b1', 'import', 'fcl', null);

-- ===========================================================================
-- 1. Structure
-- ===========================================================================
select has_table('public', 'shipments', 'shipments table exists');
select has_table('public', 'containers', 'containers table exists');
select has_table('public', 'shipment_status_events', 'status history table exists');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'every public table (including Phase 2 tables) has row level security enabled');
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name in ('shipments', 'containers', 'shipment_status_events')
      and column_name = 'company_id' and is_nullable = 'NO'),
  3, 'Phase 2 tables have a NOT NULL company_id');

-- ===========================================================================
-- 2. RBAC catalogue after the resync migration
-- ===========================================================================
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
select is(
  (select count(*)::int from public.role_permissions rp join public.roles r on r.id = rp.role_id
    join public.permissions p on p.key = rp.permission_key
    where p.is_financial and not r.can_hold_financial),
  0, 'after the resync, no non-financial role holds a financial permission');

-- ===========================================================================
-- 3. Gap-free references per company / direction / year
-- ===========================================================================
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-000000000001'),
  'IMP-' || tests.year() || '-00001', 'first import gets IMP-<year>-00001');
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-000000000003'),
  'IMP-' || tests.year() || '-00002', 'second import gets the next number');
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-000000000002'),
  'EXP-' || tests.year() || '-00001', 'exports have their own sequence');
select is((select reference from public.shipments where id = 'd2000000-0000-0000-0000-0000000000b1'),
  'IMP-' || tests.year() || '-00001', 'each company has its own sequence');
select is((select status from public.shipments where id = 'd2000000-0000-0000-0000-000000000001'),
  'booked', 'new shipments start as booked');
select is(
  (select count(*)::int from public.shipment_status_events
    where shipment_id = 'd2000000-0000-0000-0000-000000000001' and from_status is null and to_status = 'booked'),
  1, 'the initial booked status is recorded in the history');

-- Supplied reference/status are overwritten even for privileged inserts.
insert into public.shipments (id, company_id, client_id, direction, load_type, reference, status) values
  ('d2000000-0000-0000-0000-000000000004', 'a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a2',
   'export', 'fcl', 'HACKED-1', 'closed');
select is((select reference || '/' || status from public.shipments where id = 'd2000000-0000-0000-0000-000000000004'),
  'EXP-' || tests.year() || '-00002/booked', 'reference and initial status cannot be chosen by the caller');

-- ===========================================================================
-- 4. Direction-scoped write access
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000006');  -- import officer
select lives_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'lcl')$$,
  'import officer can book an import');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a2', 'export', 'fcl')$$,
  '42501', null, 'import officer cannot book an export');
select is(
  tests.affected($q$update public.shipments set vessel_name = 'MSC TEST' where id = 'd2000000-0000-0000-0000-000000000002'$q$),
  0, 'import officer cannot edit an export (0 rows)');
select is(
  tests.affected($q$update public.shipments set vessel_name = 'MSC TEMA' where id = 'd2000000-0000-0000-0000-000000000001'$q$),
  1, 'import officer can edit an import');
select is((select count(*)::int from public.shipments), 5, 'import officer can view all of the company''s shipments');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type, reference)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'IMP-1')$$,
  '42501', null, 'reference is not a writable column');
select throws_ok(
  $$update public.shipments set status = 'closed' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'status cannot be updated directly (only via change_shipment_status)');
select throws_ok(
  $$update public.shipments set direction = 'export' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'direction is not an updatable column');
select throws_ok(
  $$delete from public.shipments where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'shipments cannot be deleted');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000005');  -- export officer
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl')$$,
  '42501', null, 'export officer cannot book an import');
select is(
  tests.affected($q$update public.shipments set vessel_name = 'X' where id = 'd2000000-0000-0000-0000-000000000001'$q$),
  0, 'export officer cannot edit an import (0 rows)');
select is(
  tests.affected($q$update public.shipments set vessel_name = 'MAERSK TEMA' where id = 'd2000000-0000-0000-0000-000000000002'$q$),
  1, 'export officer can edit an export');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000007');  -- documentation officer
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl')$$,
  '42501', null, 'documentation officer cannot book shipments');
select ok((select count(*) from public.shipments) > 0, 'documentation officer can view shipments');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000008');  -- operations staff
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'export', 'fcl')$$,
  '42501', null, 'operations staff cannot book shipments');
select is(
  tests.affected($q$update public.shipments set vessel_name = 'X' where id = 'd2000000-0000-0000-0000-000000000001'$q$),
  0, 'operations staff cannot edit shipments');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000003');  -- accountant
select ok((select count(*) from public.shipments) > 0, 'accountant can view shipments');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl')$$,
  '42501', null, 'accountant cannot book shipments');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 5. Tenant isolation and referential integrity
-- ===========================================================================
call tests.act_as('b2000000-0000-0000-0000-000000000001');  -- super admin B
select is((select count(*)::int from public.shipments), 1, 'B admin sees only company B shipments');
select is((select count(*)::int from public.shipment_status_events
  where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a2'), 0, 'B admin sees no A status history');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl')$$,
  '42501', null, 'B admin cannot book into company A');
select throws_ok(
  $$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'in_transit')$$,
  '42501', null, 'B admin cannot change A shipment status');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000001');  -- super admin A
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000b1', 'import', 'fcl')$$,
  '23514', null, 'a shipment cannot reference another company''s client');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a3', 'import', 'fcl')$$,
  '23514', null, 'inactive clients cannot be booked');
select throws_ok(
  $$update public.shipments set assigned_to = 'b2000000-0000-0000-0000-000000000001' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'assignee must be a member of the same company');
select lives_ok(
  $$update public.shipments set assigned_to = 'a2000000-0000-0000-0000-000000000006' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  'a shipment can be assigned to a colleague');
select throws_ok(
  $$update public.shipments set eta = '2026-01-01', etd = '2026-02-01' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'ETA cannot be before ETD');

-- ===========================================================================
-- 6. Status workflow
-- ===========================================================================
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'in_transit', 'Sailed')$$,
  'import can move forward booked -> in transit');
select is(
  (select from_status || '>' || to_status || ':' || note || ':' || created_by::text
     from public.shipment_status_events
    where shipment_id = 'd2000000-0000-0000-0000-000000000001' and to_status = 'in_transit'),
  'booked>in_transit:Sailed:a2000000-0000-0000-0000-000000000001',
  'the change is recorded with note and actor');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'customs_clearance')$$,
  'forward moves may skip milestones');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'arrived')$$,
  '23514', null, 'moving back a step requires a note');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'arrived', 'Clearance not started yet')$$,
  'moving back one step with a note is allowed');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'booked', 'Back to start')$$,
  '23514', null, 'moving back more than one step is not allowed');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'cancelled')$$,
  '23514', null, 'imports cannot be cancelled once cargo has moved');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'loaded')$$,
  '23514', null, 'export-only statuses are rejected for imports');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'teleported')$$,
  '23514', null, 'unknown statuses are rejected');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'closed')$$,
  'a shipment can be closed');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000001', 'delivered', 'reopen')$$,
  '23514', null, 'closed is final');
select throws_ok(
  $$update public.shipments set cargo_description = 'edited' where id = 'd2000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'closed shipments cannot be edited');

select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000002', 'cargo_received')$$,
  'export can move to cargo received');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000002', 'cancelled', 'Client withdrew')$$,
  'exports can be cancelled before loading');
select lives_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000003', 'released')$$,
  'imports can jump forward several milestones');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000005');  -- export officer
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000003', 'in_transit')$$,
  '42501', null, 'export officer cannot change an import''s status');
reset role; call tests.clear_claims();

call tests.act_as('a2000000-0000-0000-0000-000000000003');  -- accountant
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000003', 'in_transit')$$,
  '42501', null, 'view-only roles cannot change status');
select ok((select count(*) from public.shipment_status_events) > 0, 'view-only roles can read the status history');
select throws_ok($$update public.shipment_status_events set note = 'rewritten'$$,
  '42501', null, 'status history cannot be updated via the API');
select throws_ok($$delete from public.shipment_status_events$$,
  '42501', null, 'status history cannot be deleted via the API');
reset role; call tests.clear_claims();

select throws_ok($$update public.shipment_status_events set note = 'rewritten'$$,
  '42501', null, 'status history is append-only even for privileged roles');

-- ===========================================================================
-- 7. Containers
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000006');  -- import officer
select ok(app.is_valid_container_number('CSQU3054383'), 'ISO 6346 reference example is valid');
select ok(not app.is_valid_container_number('CSQU3054384'), 'wrong check digit is rejected');
select ok(not app.is_valid_container_number('CSQX3054383'), 'invalid category letter is rejected');
select lives_ok(
  $$insert into public.containers (company_id, shipment_id, container_number, size_type, free_days)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000003', 'MSCU1234566', '40HC', 7)$$,
  'import officer can add a container to an import');
select throws_ok(
  $$insert into public.containers (company_id, shipment_id, container_number, size_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000003', 'MSCU1234566', '20GP')$$,
  '23505', null, 'the same container cannot be added twice to a shipment');
select throws_ok(
  $$insert into public.containers (company_id, shipment_id, container_number, size_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000003', 'MSCU1234567', '20GP')$$,
  '23514', null, 'a container number with a bad check digit is rejected');
select throws_ok(
  $$insert into public.containers (company_id, shipment_id, container_number, size_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000004', 'MAEU7654320', '20GP')$$,
  '42501', null, 'import officer cannot add containers to an export');
select throws_ok(
  $$insert into public.containers (company_id, shipment_id, container_number, size_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'd2000000-0000-0000-0000-000000000001', 'TGHU1000018', '20GP')$$,
  '23514', null, 'containers of a closed shipment cannot be changed');
select throws_ok(
  $$update public.containers set gate_out_on = '2026-01-01', discharged_on = '2026-02-01'$$,
  '23514', null, 'gate-out cannot be before discharge');
reset role; call tests.clear_claims();

call tests.act_as('b2000000-0000-0000-0000-000000000001');  -- super admin B
select is((select count(*)::int from public.containers), 0, 'B admin cannot see A containers');
select is(tests.affected($q$delete from public.containers$q$), 0, 'B admin cannot delete A containers');
select throws_ok(
  $$insert into public.containers (company_id, shipment_id, container_number, size_type)
    values ('b0b0b0b0-0000-0000-0000-0000000000b2', 'd2000000-0000-0000-0000-000000000003', 'CMAU2000025', '20GP')$$,
  '42501', null, 'B admin cannot add containers to company A''s shipments');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 8. Client portal
-- ===========================================================================
call tests.act_as('a2000000-0000-0000-0000-000000000009');  -- portal user for client A1
select is((select count(*)::int from public.shipments), 0, 'portal users cannot read the shipments table directly');
select is((select count(*)::int from public.containers), 0, 'portal users cannot read containers directly');
select is((select count(*)::int from public.shipment_status_events), 0, 'portal users cannot read status history directly');
select is(
  (select count(*)::int from public.portal_list_shipments()),
  3, 'portal list returns only the client''s own shipments');
select is(
  (select count(*)::int from public.portal_list_shipments() where client_id <> 'c3000000-0000-0000-0000-0000000000a1'),
  0, 'portal list never includes other clients');
select is(
  (select container_count::int from public.portal_list_shipments() where id = 'd2000000-0000-0000-0000-000000000003'),
  1, 'portal list includes container counts');
select hasnt_column('public', 'shipments', 'notes', 'there is no ambiguous notes column');
select ok(
  not exists (select 1 from pg_proc p, unnest(p.proargnames) as a(name)
               where p.proname = 'portal_list_shipments'
                 and a.name in ('internal_notes', 'assigned_to', 'created_by')),
  'portal list does not expose internal staff fields');
select throws_ok(
  $$insert into public.shipments (company_id, client_id, direction, load_type)
    values ('a0a0a0a0-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a1', 'import', 'fcl')$$,
  '42501', null, 'portal users cannot create bookings');
select throws_ok($$select public.change_shipment_status('d2000000-0000-0000-0000-000000000003', 'in_transit')$$,
  '42501', null, 'portal users cannot change status');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 9. Audit trail
-- ===========================================================================
select ok(
  (select count(*) from public.audit_logs
    where entity_type = 'shipments' and action = 'shipments.update'
      and actor_id = 'a2000000-0000-0000-0000-000000000006') > 0,
  'shipment edits are audited with the acting user');
select ok(
  (select count(*) from public.audit_logs where entity_type = 'containers' and action = 'containers.insert') > 0,
  'container changes are audited');

select * from finish();
rollback;
