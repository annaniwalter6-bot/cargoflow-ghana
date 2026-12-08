-- Phase 1 security tests: tenant isolation, RBAC, client isolation, guards, audit.
-- Runs entirely inside a rolled-back transaction with synthetic fixtures.
begin;

create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------------------------------------------------------------------------
-- Test helpers (rolled back with the transaction)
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

create procedure tests.act_as_anon()
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'anon', true);
end $$;

create procedure tests.clear_claims()
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
end $$;

grant execute on procedure tests.act_as(uuid) to authenticated;
grant execute on procedure tests.act_as_anon() to authenticated;

-- Runs a DML statement as the current role and returns the rows it affected.
create function tests.affected(p_sql text) returns int
language plpgsql as $$
declare v int;
begin
  execute p_sql;
  get diagnostics v = row_count;
  return v;
end $$;
grant execute on function tests.affected(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres)
--   Company A: sa, md, acc, om, exp, imp, doc, ops; portal user for client A1
--   Company B: sab (super admin)
--   nobody: authenticated user with no membership
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('a1000000-0000-0000-0000-000000000001', 'sa@a.test',   'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000002', 'md@a.test',   'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000003', 'acc@a.test',  'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000004', 'om@a.test',   'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000005', 'exp@a.test',  'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000006', 'imp@a.test',  'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000007', 'doc@a.test',  'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000008', 'ops@a.test',  'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-000000000009', 'portal@a.test', 'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-00000000000a', 'nobody@x.test', 'authenticated', 'authenticated'),
  ('b1000000-0000-0000-0000-000000000001', 'sa@b.test',   'authenticated', 'authenticated');

insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-000000000001', 'Company A'),
  ('b0b0b0b0-0000-0000-0000-000000000001', 'Company B');

insert into public.company_members (company_id, user_id, role_id)
select v.company_id::uuid, v.user_id::uuid, r.id
from (values
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'managing_director'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 'operations_manager'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000005', 'export_officer'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000006', 'import_officer'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000007', 'documentation_officer'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000008', 'operations_staff'),
  ('b0b0b0b0-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001', 'super_admin')
) as v(company_id, user_id, role_key)
join public.roles r on r.key = v.role_key;

insert into public.clients (id, company_id, name, client_code) values
  ('c1000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-000000000001', 'Acme Importers A1', 'A1'),
  ('c1000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-000000000001', 'Beta Exporters A2', 'A2'),
  ('c1000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-000000000001', 'Gamma Traders B1', 'B1');

insert into public.client_contacts (id, company_id, client_id, full_name) values
  ('c2000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000a1', 'Contact of A1'),
  ('c2000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000a2', 'Contact of A2');

insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000009');

-- ===========================================================================
-- 1. Profiles are created automatically
-- ===========================================================================
select is((select count(*)::int from public.profiles), 11, 'a profile exists for every auth user');

-- ===========================================================================
-- 2. Anonymous callers have no access
-- ===========================================================================
call tests.act_as_anon();
select throws_ok('select * from public.clients', '42501', null, 'anon cannot read clients');
select throws_ok('select * from public.companies', '42501', null, 'anon cannot read companies');
select throws_ok('select * from public.audit_logs', '42501', null, 'anon cannot read audit logs');
select throws_ok($$select public.log_audit_event(null, 'app.test')$$, '42501', null, 'anon cannot call log_audit_event');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 3. Tenant isolation (staff)
-- ===========================================================================
call tests.act_as('a1000000-0000-0000-0000-000000000001');  -- super admin A
select is((select count(*)::int from public.companies), 1, 'A admin sees exactly one company');
select is((select name from public.companies), 'Company A', 'A admin sees only Company A');
select is((select count(*)::int from public.clients), 2, 'A admin sees only A clients');
select is((select count(*)::int from public.clients where company_id = 'b0b0b0b0-0000-0000-0000-000000000001'), 0, 'A admin cannot see B clients');
select is((select count(*)::int from public.company_members where company_id = 'b0b0b0b0-0000-0000-0000-000000000001'), 0, 'A admin cannot see B members');
select throws_ok(
  $$insert into public.clients (company_id, name) values ('b0b0b0b0-0000-0000-0000-000000000001', 'Injected')$$,
  '42501', null, 'A admin cannot insert a client into company B');
select throws_ok(
  $$update public.clients set company_id = 'b0b0b0b0-0000-0000-0000-000000000001' where id = 'c1000000-0000-0000-0000-0000000000a1'$$,
  '23000', null, 'A admin cannot move a client to company B (company_id is immutable)');
select is(
  tests.affected($q$update public.clients set notes = 'hijack' where id = 'c1000000-0000-0000-0000-0000000000b1'$q$),
  0, 'A admin cannot update B client (0 rows)');
select is(
  tests.affected($q$delete from public.clients where id = 'c1000000-0000-0000-0000-0000000000b1'$q$),
  0, 'A admin cannot delete B client (0 rows)');
select throws_ok(
  $$insert into public.system_settings (company_id, key, value) values ('b0b0b0b0-0000-0000-0000-000000000001', 'x', '{}')$$,
  '42501', null, 'A admin cannot write B settings');
reset role; call tests.clear_claims();

call tests.act_as('b1000000-0000-0000-0000-000000000001');  -- super admin B
select is((select count(*)::int from public.clients), 1, 'B admin sees only B clients');
select is((select name from public.companies), 'Company B', 'B admin sees only Company B');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-00000000000a');  -- authenticated, no membership
select is((select count(*)::int from public.companies), 0, 'user without membership sees no companies');
select is((select count(*)::int from public.clients), 0, 'user without membership sees no clients');
select is((select count(*)::int from public.company_members), 0, 'user without membership sees no members');
select is((select count(*)::int from public.audit_logs), 0, 'user without membership sees no audit logs');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 4. Role-based permissions on clients
-- ===========================================================================
call tests.act_as('a1000000-0000-0000-0000-000000000008');  -- operations staff
select is((select count(*)::int from public.clients), 2, 'operations staff can view clients');
select throws_ok(
  $$insert into public.clients (company_id, name) values ('a0a0a0a0-0000-0000-0000-000000000001', 'Nope Ltd')$$,
  '42501', null, 'operations staff cannot create clients');
select is(
  tests.affected($q$update public.clients set notes = 'x' where company_id = 'a0a0a0a0-0000-0000-0000-000000000001'$q$),
  0, 'operations staff cannot update clients');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000004');  -- operations manager
select lives_ok(
  $$insert into public.clients (id, company_id, name, created_by) values ('c1000000-0000-0000-0000-0000000000a3', 'a0a0a0a0-0000-0000-0000-000000000001', 'Created By OM', 'a1000000-0000-0000-0000-000000000004')$$,
  'operations manager can create clients');
select is(
  tests.affected($q$update public.clients set notes = 'ok' where id = 'c1000000-0000-0000-0000-0000000000a3'$q$),
  1, 'operations manager can update clients');
select is(
  tests.affected($q$delete from public.clients where id = 'c1000000-0000-0000-0000-0000000000a3'$q$),
  0, 'operations manager cannot delete clients');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000001');  -- super admin
select is(
  tests.affected($q$delete from public.clients where id = 'c1000000-0000-0000-0000-0000000000a3'$q$),
  1, 'super admin can delete clients');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 5. Financial permissions
-- ===========================================================================
select is(
  (select count(*)::int
     from public.role_permissions rp
     join public.roles r on r.id = rp.role_id
     join public.permissions p on p.key = rp.permission_key
    where p.is_financial and not r.can_hold_financial),
  0, 'no non-financial role holds a financial permission');

select results_eq(
  $$select r.key::text from public.roles r
     where exists (select 1 from public.role_permissions rp join public.permissions p on p.key = rp.permission_key
                    where rp.role_id = r.id and p.is_financial)
     order by r.key$$,
  $$values ('accountant'), ('managing_director'), ('super_admin')$$,
  'only Accountant, Managing Director and Super Administrator hold financial permissions');

select throws_ok(
  $$insert into public.role_permissions (role_id, permission_key)
    select id, 'finance.view' from public.roles where key = 'operations_manager'$$,
  '23514', null, 'database refuses to grant a financial permission to Operations Manager');
select throws_ok(
  $$insert into public.role_permissions (role_id, permission_key)
    select id, 'invoices.approve' from public.roles where key = 'client'$$,
  '23514', null, 'database refuses to grant a financial permission to Client');

call tests.act_as('a1000000-0000-0000-0000-000000000003');  -- accountant
select ok(app.has_permission('a0a0a0a0-0000-0000-0000-000000000001', 'finance.view'), 'accountant has finance.view');
select ok(app.has_permission('a0a0a0a0-0000-0000-0000-000000000001', 'invoices.draft'), 'accountant can draft invoices');
select ok(not app.has_permission('a0a0a0a0-0000-0000-0000-000000000001', 'invoices.approve'), 'accountant cannot approve invoices');
select ok(not app.has_permission('b0b0b0b0-0000-0000-0000-000000000001', 'finance.view'), 'accountant has no permission in another company');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000002');  -- managing director
select ok(app.has_permission('a0a0a0a0-0000-0000-0000-000000000001', 'finance.view'), 'managing director has finance.view');
select ok(app.has_permission('a0a0a0a0-0000-0000-0000-000000000001', 'invoices.approve'), 'managing director can approve invoices');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000001');  -- super admin
select ok(app.has_permission('a0a0a0a0-0000-0000-0000-000000000001', 'finance.view'), 'super admin has finance.view');
select ok(app.has_permission('a0a0a0a0-0000-0000-0000-000000000001', 'invoices.approve'), 'super admin can approve invoices');
reset role; call tests.clear_claims();

-- Every operational role is denied every financial permission.
select is(
  (select count(*)::int from (
     values ('a1000000-0000-0000-0000-000000000004'), ('a1000000-0000-0000-0000-000000000005'),
            ('a1000000-0000-0000-0000-000000000006'), ('a1000000-0000-0000-0000-000000000007'),
            ('a1000000-0000-0000-0000-000000000008')) u(id)
     join public.company_members m on m.user_id = u.id::uuid
     join public.role_permissions rp on rp.role_id = m.role_id
     join public.permissions p on p.key = rp.permission_key and p.is_financial),
  0, 'operations manager, officers and staff hold zero financial permissions');

-- ===========================================================================
-- 6. Catalogue is read-only to API users
-- ===========================================================================
call tests.act_as('a1000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.roles), 9, 'all nine roles are readable');
select throws_ok($$insert into public.roles (key, name) values ('rogue', 'Rogue')$$, '42501', null, 'API users cannot create roles');
select throws_ok($$delete from public.role_permissions$$, '42501', null, 'API users cannot edit role permissions');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 7. Memberships
-- ===========================================================================
call tests.act_as('a1000000-0000-0000-0000-000000000005');  -- export officer
select is((select count(*)::int from public.company_members), 1, 'export officer sees only their own membership');
select throws_ok(
  $$insert into public.company_members (company_id, user_id, role_id)
    select 'a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-00000000000a', id from public.roles where key = 'operations_staff'$$,
  '42501', null, 'export officer cannot add members');
select is(
  tests.affected($q$update public.company_members set role_id = (select id from public.roles where key = 'super_admin') where user_id = 'a1000000-0000-0000-0000-000000000005'$q$),
  0, 'staff cannot promote themselves (RLS filters the row)');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000004');  -- operations manager (members.view only)
select is((select count(*)::int from public.company_members), 8, 'operations manager can view all A members');
select throws_ok(
  $$insert into public.company_members (company_id, user_id, role_id)
    select 'a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-00000000000a', id from public.roles where key = 'operations_staff'$$,
  '42501', null, 'operations manager cannot manage members');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000001');  -- super admin
select lives_ok(
  $$insert into public.company_members (company_id, user_id, role_id)
    select 'a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-00000000000a', id from public.roles where key = 'operations_staff'$$,
  'super admin can add a member');
select throws_ok(
  $$update public.company_members set role_id = (select id from public.roles where key = 'accountant') where user_id = 'a1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'super admin cannot change their own role');
select throws_ok(
  $$delete from public.company_members where user_id = 'a1000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'the only super admin cannot remove their own membership');
select throws_ok(
  $$insert into public.company_members (company_id, user_id, role_id)
    select 'b0b0b0b0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000008', id from public.roles where key = 'operations_staff'$$,
  '42501', null, 'super admin of A cannot add members to company B');
reset role; call tests.clear_claims();

select throws_ok(
  $$insert into public.company_members (company_id, user_id, role_id)
    select 'a0a0a0a0-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001', id from public.roles where key = 'client'$$,
  '23514', null, 'client role cannot be used for staff membership');
select throws_ok(
  $$update public.company_members set status = 'suspended' where user_id = 'b1000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'the last active super admin of a company cannot be suspended');
-- With a second super admin present, the self-service guards still apply.
update public.company_members set role_id = (select id from public.roles where key = 'super_admin')
 where user_id = 'a1000000-0000-0000-0000-000000000002';
call tests.act_as('a1000000-0000-0000-0000-000000000001');
select throws_ok(
  $$delete from public.company_members where user_id = 'a1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'a super admin cannot remove their own membership even when others exist');
select throws_ok(
  $$update public.company_members set status = 'suspended' where user_id = 'a1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'a super admin cannot suspend themselves');
select lives_ok(
  $$update public.company_members set status = 'suspended' where user_id = 'a1000000-0000-0000-0000-000000000002'$$,
  'a super admin can suspend another super admin while one remains active');
reset role; call tests.clear_claims();
update public.company_members set status = 'active' where user_id = 'a1000000-0000-0000-0000-000000000002';
update public.company_members set role_id = (select id from public.roles where key = 'managing_director')
 where user_id = 'a1000000-0000-0000-0000-000000000002';

select throws_ok(
  $$update public.company_members set company_id = 'b0b0b0b0-0000-0000-0000-000000000001' where user_id = 'a1000000-0000-0000-0000-000000000008'$$,
  '23000', null, 'membership company_id is immutable');

-- ===========================================================================
-- 8. Staff / client separation
-- ===========================================================================
select throws_ok(
  $$insert into public.company_members (company_id, user_id, role_id)
    select 'a0a0a0a0-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000009', id from public.roles where key = 'operations_staff'$$,
  '23514', null, 'a portal user cannot also become staff');
select throws_ok(
  $$insert into public.client_portal_users (company_id, client_id, user_id)
    values ('a0a0a0a0-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000a2', 'a1000000-0000-0000-0000-000000000008')$$,
  '23514', null, 'a staff member cannot also become a portal user');
select throws_ok(
  $$insert into public.client_portal_users (company_id, client_id, user_id)
    values ('b0b0b0b0-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000a2', 'a1000000-0000-0000-0000-000000000009')$$,
  '23503', null, 'portal link cannot pair a client with another company');
select throws_ok(
  $$insert into public.client_contacts (company_id, client_id, full_name)
    values ('b0b0b0b0-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000a1', 'Cross Tenant')$$,
  '23503', null, 'contact cannot reference a client of another company');

-- ===========================================================================
-- 9. Client portal isolation
-- ===========================================================================
call tests.act_as('a1000000-0000-0000-0000-000000000009');  -- portal user for A1
select is((select count(*)::int from public.clients), 1, 'portal user sees exactly one client');
select is((select client_code from public.clients), 'A1', 'portal user sees only their own client');
select is((select count(*)::int from public.client_contacts), 1, 'portal user sees only their own client contacts');
select is((select count(*)::int from public.client_contacts where client_id = 'c1000000-0000-0000-0000-0000000000a2'), 0, 'portal user cannot see another client''s contacts');
select is((select count(*)::int from public.companies), 1, 'portal user can read their forwarder company');
select is((select count(*)::int from public.company_members), 0, 'portal user cannot see staff memberships');
select is((select count(*)::int from public.profiles where id <> 'a1000000-0000-0000-0000-000000000009'), 0, 'portal user cannot see staff profiles');
select is((select count(*)::int from public.audit_logs), 0, 'portal user cannot read audit logs');
select is((select count(*)::int from public.system_settings), 0, 'portal user cannot read system settings');
select is((select count(*)::int from public.client_portal_users), 1, 'portal user sees only their own portal link');
select throws_ok(
  $$insert into public.clients (company_id, name) values ('a0a0a0a0-0000-0000-0000-000000000001', 'Portal Created')$$,
  '42501', null, 'portal user cannot create clients');
select is(
  tests.affected($q$update public.clients set notes = 'edit' where id = 'c1000000-0000-0000-0000-0000000000a1'$q$),
  0, 'portal user cannot edit their client record');
select throws_ok(
  $$insert into public.client_portal_users (company_id, client_id, user_id)
    values ('a0a0a0a0-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000a2', 'a1000000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'portal user cannot grant portal access');
reset role; call tests.clear_claims();

-- Suspended portal link removes access.
update public.client_portal_users set status = 'suspended' where user_id = 'a1000000-0000-0000-0000-000000000009';
call tests.act_as('a1000000-0000-0000-0000-000000000009');
select is((select count(*)::int from public.clients), 0, 'suspended portal user sees no clients');
reset role; call tests.clear_claims();
update public.client_portal_users set status = 'active' where user_id = 'a1000000-0000-0000-0000-000000000009';

-- ===========================================================================
-- 10. Profiles
-- ===========================================================================
call tests.act_as('a1000000-0000-0000-0000-000000000008');
select lives_ok($$update public.profiles set full_name = 'Ops Person' where id = 'a1000000-0000-0000-0000-000000000008'$$, 'user can edit own name');
select throws_ok($$update public.profiles set is_active = false where id = 'a1000000-0000-0000-0000-000000000008'$$, '42501', null, 'user cannot change is_active');
select throws_ok($$update public.profiles set email = 'x@y.z' where id = 'a1000000-0000-0000-0000-000000000008'$$, '42501', null, 'user cannot change profile email');
select is(
  tests.affected($q$update public.profiles set full_name = 'Hacked' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'user cannot edit another profile');
select is((select count(*)::int from public.profiles where id = 'b1000000-0000-0000-0000-000000000001'), 0, 'staff cannot see profiles from another company');
reset role; call tests.clear_claims();

-- Deactivated accounts lose all access.
update public.profiles set is_active = false where id = 'a1000000-0000-0000-0000-000000000008';
call tests.act_as('a1000000-0000-0000-0000-000000000008');
select is((select count(*)::int from public.clients), 0, 'deactivated user sees no clients');
select is((select count(*)::int from public.companies), 0, 'deactivated user sees no company');
reset role; call tests.clear_claims();
update public.profiles set is_active = true where id = 'a1000000-0000-0000-0000-000000000008';

-- ===========================================================================
-- 11. System settings
-- ===========================================================================
select is((select count(*)::int from public.system_settings where company_id = 'a0a0a0a0-0000-0000-0000-000000000001'), 2, 'new companies get default settings');

call tests.act_as('a1000000-0000-0000-0000-000000000008');  -- operations staff: no settings.view
select is((select count(*)::int from public.system_settings), 0, 'operations staff cannot read settings');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000004');  -- operations manager: settings.view only
select is((select count(*)::int from public.system_settings), 2, 'operations manager can read settings');
select is(
  tests.affected($q$update public.system_settings set value = '{"x":1}' where key = 'locale'$q$),
  0, 'operations manager cannot change settings');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000001');  -- super admin
select is(
  tests.affected($q$update public.system_settings set value = '{"timezone":"Africa/Accra","country":"GH","x":1}' where key = 'locale'$q$),
  1, 'super admin can change settings');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 12. Audit log
-- ===========================================================================
-- Row-level audit for the update just made, attributed to the actor.
select is(
  (select count(*)::int from public.audit_logs
    where action = 'system_settings.update' and actor_id = 'a1000000-0000-0000-0000-000000000001'),
  1, 'settings change is audited with the acting user');
select is(
  (select count(*)::int from public.audit_logs where action = 'clients.insert' and entity_type = 'clients'),
  4, 'client creation is audited (3 fixtures + 1 created by operations manager)');
select is(
  (select count(*)::int from public.audit_logs where action = 'clients.delete'),
  1, 'client deletion is audited');

call tests.act_as('a1000000-0000-0000-0000-000000000001');  -- super admin has audit.view
select cmp_ok((select count(*)::int from public.audit_logs), '>', 0, 'super admin can read the audit log');
select is((select count(*)::int from public.audit_logs where company_id = 'b0b0b0b0-0000-0000-0000-000000000001'), 0, 'audit log is tenant-isolated');
select throws_ok($$insert into public.audit_logs (action) values ('forged')$$, '42501', null, 'API users cannot forge audit rows');
select throws_ok($$update public.audit_logs set action = 'x'$$, '42501', null, 'API users cannot edit audit rows');
select throws_ok($$delete from public.audit_logs$$, '42501', null, 'API users cannot delete audit rows');
reset role; call tests.clear_claims();

call tests.act_as('a1000000-0000-0000-0000-000000000008');  -- no audit.view
select is((select count(*)::int from public.audit_logs), 0, 'staff without audit.view cannot read audit logs');
reset role; call tests.clear_claims();

select throws_ok($$update public.audit_logs set action = 'x'$$, '42501', null, 'even the table owner cannot update audit rows');
select throws_ok($$delete from public.audit_logs$$, '42501', null, 'even the table owner cannot delete audit rows');
select throws_ok($$truncate public.audit_logs$$, '42501', null, 'even the table owner cannot truncate the audit log');

-- log_audit_event RPC
call tests.act_as('a1000000-0000-0000-0000-000000000008');
select lives_ok(
  $$select public.log_audit_event('a0a0a0a0-0000-0000-0000-000000000001', 'auth.login', null, null, '{"ok":true}')$$,
  'member can log an application event for their own company');
select throws_ok(
  $$select public.log_audit_event('b0b0b0b0-0000-0000-0000-000000000001', 'auth.login')$$,
  '42501', null, 'cannot log events into another company');
select throws_ok(
  $$select public.log_audit_event('a0a0a0a0-0000-0000-0000-000000000001', 'clients.insert')$$,
  '22023', null, 'cannot spoof row-level audit action names');
reset role; call tests.clear_claims();
select is(
  (select actor_id::text from public.audit_logs where action = 'auth.login' and company_id = 'a0a0a0a0-0000-0000-0000-000000000001'),
  'a1000000-0000-0000-0000-000000000008', 'RPC records the real caller as actor');

-- ===========================================================================
-- 13. Structure checks
-- ===========================================================================
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'every public table has row level security enabled');

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name in ('clients', 'client_contacts', 'client_portal_users', 'company_members', 'system_settings')
      and column_name = 'company_id' and is_nullable = 'NO'),
  5, 'all company-owned tables have a NOT NULL company_id');

select * from finish();
rollback;
