-- Client portal: shipment detail, container numbers and documents (owner
-- decision 2026-12-10). Portal users see only their own client's shipments,
-- never cancelled ones or other clients'; staff and other companies are
-- unaffected. Rolled back.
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
create function public.tests_affected(p_sql text) returns int
language plpgsql as $$
declare v int;
begin
  execute p_sql;
  get diagnostics v = row_count;
  return v;
end $$;
grant execute on function public.tests_affected(text) to authenticated;

-- Company A14: super admin ...01, accountant ...03 (no documents.manage), portal user of client X ...08, portal user of client Y ...09.
-- Company B14: super admin.
insert into auth.users (id, email, aud, role) values
  ('a1400000-0000-0000-0000-000000000001', 'sa@a14.test', 'authenticated', 'authenticated'),
  ('a1400000-0000-0000-0000-000000000003', 'acc@a14.test', 'authenticated', 'authenticated'),
  ('a1400000-0000-0000-0000-000000000008', 'x@a14.test', 'authenticated', 'authenticated'),
  ('a1400000-0000-0000-0000-000000000009', 'y@a14.test', 'authenticated', 'authenticated'),
  ('b1400000-0000-0000-0000-000000000001', 'sa@b14.test', 'authenticated', 'authenticated');
insert into public.companies (id, name, address) values
  ('a0a0a0a0-0000-0000-0000-000000000a14', 'Company A14', 'Tema Community 1'),
  ('b0b0b0b0-0000-0000-0000-000000000b14', 'Company B14', null);
insert into public.company_members (company_id, user_id, role_id)
select v.c::uuid, v.u::uuid, r.id from (values
  ('a0a0a0a0-0000-0000-0000-000000000a14', 'a1400000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-000000000a14', 'a1400000-0000-0000-0000-000000000003', 'accountant'),
  ('b0b0b0b0-0000-0000-0000-000000000b14', 'b1400000-0000-0000-0000-000000000001', 'super_admin')
) v(c, u, k) join public.roles r on r.key = v.k;
insert into public.clients (id, company_id, name) values
  ('c1400000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-000000000a14', 'Client X'),
  ('c1400000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-000000000a14', 'Client Y');
insert into public.client_portal_users (company_id, client_id, user_id) values
  ('a0a0a0a0-0000-0000-0000-000000000a14', 'c1400000-0000-0000-0000-0000000000a1', 'a1400000-0000-0000-0000-000000000008'),
  ('a0a0a0a0-0000-0000-0000-000000000a14', 'c1400000-0000-0000-0000-0000000000a2', 'a1400000-0000-0000-0000-000000000009');
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity, booking_reference, bill_of_lading_no, vessel_name) values
  ('51400000-0000-0000-0000-0000000000e1', 'a0a0a0a0-0000-0000-0000-000000000a14', 'c1400000-0000-0000-0000-0000000000a1', 'export', 'fcl', 'Cocoa beans', 'BKG-14', 'MEDU1400001', 'MSC Accra'),
  ('51400000-0000-0000-0000-0000000000e2', 'a0a0a0a0-0000-0000-0000-000000000a14', 'c1400000-0000-0000-0000-0000000000a2', 'export', 'fcl', 'Cashew', null, null, null),
  ('51400000-0000-0000-0000-0000000000e3', 'a0a0a0a0-0000-0000-0000-000000000a14', 'c1400000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Tiles', null, null, null);

-- Staff record containers and upload documents.
call tests.act_as('a1400000-0000-0000-0000-000000000001');
select public.record_depot_container('51400000-0000-0000-0000-0000000000e1', 'MSCU1234566', '40HC', 'SL 0099', 'empty_collected', 'Tema depot');
select public.record_depot_container('51400000-0000-0000-0000-0000000000e1', 'MAEU7654320', '20GP');
select public.record_depot_container('51400000-0000-0000-0000-0000000000e2', 'CSQU3054383', '40GP', 'SL Y');
select public.record_depot_container('51400000-0000-0000-0000-0000000000e3', 'CMAU5550004', '40GP');
call tests.as_postgres();
insert into public.shipment_documents (id, company_id, shipment_id, document_type, title, storage_path, file_name, content_type, size_bytes) values
  ('d1400000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-000000000a14', '51400000-0000-0000-0000-0000000000e1', 'bill_of_lading', 'Draft B/L',
   'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/bl.pdf', 'bl.pdf', 'application/pdf', 1200),
  ('d1400000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-000000000a14', '51400000-0000-0000-0000-0000000000e1', 'packing_list', 'Packing list',
   'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/pl.pdf', 'pl.pdf', 'application/pdf', 900),
  ('d1400000-0000-0000-0000-000000000003', 'a0a0a0a0-0000-0000-0000-000000000a14', '51400000-0000-0000-0000-0000000000e2', 'other', 'Client Y paper',
   'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e2/y.pdf', 'y.pdf', 'application/pdf', 500),
  ('d1400000-0000-0000-0000-000000000004', 'a0a0a0a0-0000-0000-0000-000000000a14', '51400000-0000-0000-0000-0000000000e3', 'other', 'Tiles invoice copy',
   'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e3/t.pdf', 't.pdf', 'application/pdf', 500);
insert into public.shipment_documents (id, company_id, shipment_id, document_type, title, storage_path, file_name, content_type, size_bytes, client_visible) values
  ('d1400000-0000-0000-0000-000000000005', 'a0a0a0a0-0000-0000-0000-000000000a14', '51400000-0000-0000-0000-0000000000e1', 'other', 'Haulier cost note',
   'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/cost.pdf', 'cost.pdf', 'application/pdf', 700, false);
insert into storage.objects (bucket_id, name) values
  ('shipment-documents', 'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/bl.pdf'),
  ('shipment-documents', 'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/pl.pdf'),
  ('shipment-documents', 'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/orphan.pdf'),
  ('shipment-documents', 'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/cost.pdf'),
  ('shipment-documents', 'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e2/y.pdf'),
  ('shipment-documents', 'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e3/t.pdf');

-- Cancel the import: the client no longer sees it in the portal.
call tests.act_as('a1400000-0000-0000-0000-000000000001');
select public.change_shipment_status('51400000-0000-0000-0000-0000000000e3', 'cancelled', 'Client withdrew');

-- ===========================================================================
-- 1. Client X sees its own shipment, containers and documents
-- ===========================================================================
call tests.act_as('a1400000-0000-0000-0000-000000000008');
select is((select count(*)::int from public.portal_get_shipment('51400000-0000-0000-0000-0000000000e1')), 1, 'client sees its shipment');
select is((select bill_of_lading_no from public.portal_get_shipment('51400000-0000-0000-0000-0000000000e1')), 'MEDU1400001', 'with the B/L number');
select is((select client_name from public.portal_get_shipment('51400000-0000-0000-0000-0000000000e1')), 'Client X', 'and its client name');
select is((select company_name from public.portal_get_shipment('51400000-0000-0000-0000-0000000000e1')), 'Company A14', 'and the forwarder''s name');
select results_eq(
  $$ select container_number, size_type, seal_number, last_event from public.portal_shipment_containers('51400000-0000-0000-0000-0000000000e1') $$,
  $$ values ('MAEU7654320'::text, '20GP'::text, null::text, null::text), ('MSCU1234566', '40HC', 'SL 0099', 'empty_collected') $$,
  'client sees every container number, size, seal and latest movement');
select is((select last_location from public.portal_shipment_containers('51400000-0000-0000-0000-0000000000e1') where container_number = 'MSCU1234566'),
  'Tema depot', 'and where it happened');
select is((select count(*)::int from public.portal_shipment_documents('51400000-0000-0000-0000-0000000000e1')), 2, 'client sees the documents shared with it');
select is((select count(*)::int from public.portal_shipment_documents('51400000-0000-0000-0000-0000000000e1') where title = 'Haulier cost note'), 0, 'but not a document marked internal');
select is((select count(*)::int from public.portal_get_document('d1400000-0000-0000-0000-000000000005')), 0, 'and cannot fetch the internal document');
select is((select storage_path from public.portal_get_document('d1400000-0000-0000-0000-000000000001')),
  'a0a0a0a0-0000-0000-0000-000000000a14/51400000-0000-0000-0000-0000000000e1/bl.pdf', 'and can fetch one for download');
select is((select count(*)::int from storage.objects where bucket_id = 'shipment-documents'), 2,
  'Storage lets the client read only shared files registered on its shipment (not internal or unregistered files)');

-- ===========================================================================
-- 2. Isolation
-- ===========================================================================
select is((select count(*)::int from public.portal_get_shipment('51400000-0000-0000-0000-0000000000e2')), 0, 'another client''s shipment is invisible');
select is((select count(*)::int from public.portal_shipment_containers('51400000-0000-0000-0000-0000000000e2')), 0, 'and its containers');
select is((select count(*)::int from public.portal_shipment_documents('51400000-0000-0000-0000-0000000000e2')), 0, 'and its documents');
select is((select count(*)::int from public.portal_get_document('d1400000-0000-0000-0000-000000000003')), 0, 'and cannot fetch its document');
select is((select count(*)::int from public.portal_get_shipment('51400000-0000-0000-0000-0000000000e3')), 0, 'cancelled shipments are hidden');
select is((select count(*)::int from public.portal_shipment_containers('51400000-0000-0000-0000-0000000000e3')), 0, 'with their containers');
select is((select count(*)::int from public.portal_shipment_documents('51400000-0000-0000-0000-0000000000e3')), 0, 'and documents');
select is((select count(*)::int from public.shipment_documents), 0, 'portal users still have no direct access to the documents table');
select is((select count(*)::int from public.shipment_containers), 0, 'or to container links');

call tests.act_as('a1400000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.portal_shipment_containers('51400000-0000-0000-0000-0000000000e2')), 1, 'client Y sees its own container');
select is((select count(*)::int from public.portal_shipment_documents('51400000-0000-0000-0000-0000000000e1')), 0, 'but not client X''s documents');
select is((select count(*)::int from storage.objects where bucket_id = 'shipment-documents'), 1, 'and only its own file in Storage');

-- Staff of another company get nothing from the portal functions.
call tests.act_as('b1400000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.portal_get_shipment('51400000-0000-0000-0000-0000000000e1')), 0, 'another company''s staff get nothing');
select is((select count(*)::int from storage.objects where bucket_id = 'shipment-documents'), 0, 'nor its files');

-- The forwarder's own staff keep their normal access.
call tests.act_as('a1400000-0000-0000-0000-000000000001');
select is((select count(*)::int from storage.objects where bucket_id = 'shipment-documents'), 6, 'staff still read every file of their company');
select is((select client_visible from public.shipment_documents where id = 'd1400000-0000-0000-0000-000000000001'), true, 'documents are shared with the client by default');

-- ===========================================================================
-- 3. Staff switch sharing per document
-- ===========================================================================
select is(tests_affected($$ update public.shipment_documents set client_visible = true where id = 'd1400000-0000-0000-0000-000000000005' $$), 1,
  'staff with documents.manage share an internal document');
call tests.act_as('a1400000-0000-0000-0000-000000000008');
select is((select count(*)::int from public.portal_shipment_documents('51400000-0000-0000-0000-0000000000e1')), 3, 'the client now sees it');
call tests.act_as('a1400000-0000-0000-0000-000000000001');
select lives_ok($$ update public.shipment_documents set client_visible = false where id = 'd1400000-0000-0000-0000-000000000001' $$, 'and can hide one again');
call tests.act_as('a1400000-0000-0000-0000-000000000008');
select is((select count(*)::int from public.portal_get_document('d1400000-0000-0000-0000-000000000001')), 0, 'a hidden document can no longer be fetched');
select is((select count(*)::int from storage.objects where name like '%/bl.pdf'), 0, 'nor read from Storage');
call tests.act_as('a1400000-0000-0000-0000-000000000003');
select is(tests_affected($$ update public.shipment_documents set client_visible = true where id = 'd1400000-0000-0000-0000-000000000001' $$), 0,
  'staff without documents.manage cannot change sharing');
call tests.as_postgres();
select is((select count(*)::int from public.audit_logs where action = 'shipment_documents.update'), 2, 'sharing changes are audited');

-- ===========================================================================
-- 4. Privileges
-- ===========================================================================
call tests.as_postgres();
select is(has_function_privilege('anon', 'public.portal_shipment_documents(uuid)', 'execute'), false, 'anonymous users cannot call the portal functions');
select is(has_function_privilege('anon', 'public.portal_get_document(uuid)', 'execute'), false, 'nor fetch documents');

select * from finish();
rollback;
