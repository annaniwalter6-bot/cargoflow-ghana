-- Phase 6 tests: self-service companies (sign-up -> pending -> platform approval),
-- company status gating, platform console, shareable staff / client invitations.
-- Rolled-back transaction.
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

create procedure tests.as_anon()
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on procedure tests.as_anon() to authenticated;

create procedure tests.as_postgres()
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
grant execute on procedure tests.as_postgres() to authenticated, anon;

create table tests.vals (k text primary key, v text not null);
grant select, insert, update on tests.vals to authenticated, anon;
create function tests.v(p_key text) returns text language sql stable as $$ select v from tests.vals where k = p_key $$;

create function tests.company(p_id uuid) returns public.companies
language sql stable security definer as $$ select * from public.companies where id = p_id $$;
create function tests.company_of(p_user uuid) returns uuid
language sql stable security definer as $$ select company_id from public.company_members where user_id = p_user $$;
create function tests.role_of(p_user uuid) returns text
language sql stable security definer as $$
  select r.key from public.company_members m join public.roles r on r.id = m.role_id where m.user_id = p_user $$;
create function tests.portal_client_of(p_user uuid) returns uuid
language sql stable security definer as $$ select client_id from public.client_portal_users where user_id = p_user $$;
create function tests.audit(p_action text, p_company uuid) returns bigint
language sql stable security definer as $$ select count(*) from public.audit_logs where action = p_action and company_id = p_company $$;
create function tests.inv_hash_count(p_token text) returns bigint
language sql stable security definer as $$ select count(*) from public.company_invitations where token_hash = p_token $$;
grant execute on all functions in schema tests to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Fixtures
--   ...01 new signer (confirmed)    ...02 unconfirmed signer   ...03 platform admin
--   ...04 invited staff (confirmed) ...05 wrong-email user     ...06 invited client contact
--   b6..01 super_admin of active Company B6, b6..02 its operations_staff
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role, email_confirmed_at)
select v.id::uuid, v.email, 'authenticated', 'authenticated', v.confirmed from (values
  ('a6000000-0000-0000-0000-000000000001', 'founder@a6.test', now()),
  ('a6000000-0000-0000-0000-000000000002', 'unconfirmed@a6.test', null),
  ('a6000000-0000-0000-0000-000000000003', 'owner@platform.test', now()),
  ('a6000000-0000-0000-0000-000000000004', 'newhire@a6.test', now()),
  ('a6000000-0000-0000-0000-000000000005', 'someone-else@a6.test', now()),
  ('a6000000-0000-0000-0000-000000000006', 'Buyer@Client.test', now()),
  ('b6000000-0000-0000-0000-000000000001', 'sa@b6.test', now()),
  ('b6000000-0000-0000-0000-000000000002', 'ops@b6.test', now())
) as v(id, email, confirmed);

insert into public.companies (id, name) values ('b0b0b0b0-0000-0000-0000-0000000000b6', 'Company B6');
insert into public.company_members (company_id, user_id, role_id)
select 'b0b0b0b0-0000-0000-0000-0000000000b6', v.u::uuid, r.id
from (values ('b6000000-0000-0000-0000-000000000001', 'super_admin'),
             ('b6000000-0000-0000-0000-000000000002', 'operations_staff')) v(u, k)
join public.roles r on r.key = v.k;
insert into public.clients (id, company_id, name, status) values
  ('c6000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b6', 'Buyer B1', 'active');
insert into public.platform_admins (user_id) values ('a6000000-0000-0000-0000-000000000003');

-- ===========================================================================
-- 1. Existing companies default to active; status columns are protected
-- ===========================================================================
select is((tests.company('b0b0b0b0-0000-0000-0000-0000000000b6')).status, 'active', 'existing/new companies default to active');

call tests.act_as('b6000000-0000-0000-0000-000000000001');
select throws_ok($$ update public.companies set status = 'suspended' where id = 'b0b0b0b0-0000-0000-0000-0000000000b6' $$,
  '42501', null, 'a company admin cannot change the company status (no column grant)');
select lives_ok($$ update public.companies set phone = '+233 20 000 0000' where id = 'b0b0b0b0-0000-0000-0000-0000000000b6' $$,
  'a company admin can still edit the company profile');
select is((tests.company('b0b0b0b0-0000-0000-0000-0000000000b6')).phone, '+233 20 000 0000', 'profile edit saved');
select is(public.am_i_platform_admin(), false, 'a company admin is not a platform admin');
select throws_ok($$ select * from public.platform_companies() $$, '42501', null, 'platform console is closed to company admins');
select throws_ok($$ select public.platform_set_company_status('b0b0b0b0-0000-0000-0000-0000000000b6', 'suspended', 'nope') $$,
  '42501', null, 'company admins cannot suspend companies');
select throws_ok($$ select count(*) from public.platform_admins $$, '42501', null, 'platform_admins is closed to app users');

-- ===========================================================================
-- 2. Sign-up: create my company
-- ===========================================================================
call tests.as_anon();
select throws_ok($$ select public.create_my_company('Anon Ltd') $$, '42501', null, 'anonymous users cannot create a company');

call tests.act_as('a6000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.create_my_company('Unconfirmed Ltd') $$, '42501', 'Please confirm your email address first',
  'an unconfirmed email cannot create a company');

call tests.act_as('a6000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.create_my_company(' x ') $$, '23514', null, 'company name is validated');
select lives_ok($$ insert into tests.vals values ('A6', public.create_my_company('  Founder Freight  ', '+233 24 111 2222', 'Tema', 'C0001')::text) $$,
  'a confirmed user can create a company');
select is((tests.company(tests.v('A6')::uuid)).status, 'pending', 'the new company is pending approval');
select is((tests.company(tests.v('A6')::uuid)).name, 'Founder Freight', 'name is trimmed');
select is((tests.company(tests.v('A6')::uuid)).created_by, 'a6000000-0000-0000-0000-000000000001'::uuid, 'creator recorded');
select is(tests.role_of('a6000000-0000-0000-0000-000000000001'), 'super_admin', 'the creator becomes the company administrator');
select is(tests.audit('app.company.signed_up', tests.v('A6')::uuid), 1::bigint, 'sign-up is audited');
select throws_ok($$ select public.create_my_company('Second Co') $$, '23514', 'Your account already belongs to a company',
  'one company per account');

-- Pending company grants nothing yet.
select is(app.has_permission(tests.v('A6')::uuid, 'clients.view'), false, 'pending company: no permissions');
select is(app.is_company_member(tests.v('A6')::uuid), false, 'pending company: not an active member');
select is((select count(*) from public.companies)::int, 0, 'pending company: company row hidden by RLS');
select throws_ok($$ insert into public.clients (company_id, name) values (tests.v('A6')::uuid, 'Early Client') $$,
  '42501', null, 'pending company: cannot add clients');
select results_eq($$ select company_status, membership_status from public.my_workspace_status() $$,
  $$ values ('pending'::text, 'active'::text) $$, 'my_workspace_status reports pending');
select throws_ok($$ select public.create_invitation(tests.v('A6')::uuid, 'staff', 'newhire@a6.test', 'operations_staff') $$,
  '42501', null, 'pending company: cannot invite staff');

-- The self-membership bypass flag cannot be abused directly.
call tests.act_as('a6000000-0000-0000-0000-000000000005');
select throws_ok($$
  select set_config('app.membership_rpc', 'on', true);
  insert into public.company_members (company_id, user_id, role_id)
  select 'b0b0b0b0-0000-0000-0000-0000000000b6', 'a6000000-0000-0000-0000-000000000005', id from public.roles where key = 'super_admin' $$,
  '42501', null, 'setting the bypass flag does not let a user join a company (RLS still applies)');

-- ===========================================================================
-- 3. Platform console: list, approve, suspend
-- ===========================================================================
call tests.act_as('a6000000-0000-0000-0000-000000000003');
select is(public.am_i_platform_admin(), true, 'platform admin recognised');
select is((select status from public.platform_companies() where id = tests.v('A6')::uuid), 'pending', 'console lists the pending company');
select is((select creator_email from public.platform_companies() where id = tests.v('A6')::uuid), 'founder@a6.test', 'console shows who signed up');
select is((select status from public.platform_companies() limit 1), 'pending', 'pending companies are listed first');
select throws_ok($$ select public.platform_set_company_status(tests.v('A6')::uuid, 'pending') $$, '22023', null, 'status must be active or suspended');
select throws_ok($$ select public.platform_set_company_status(tests.v('A6')::uuid, 'suspended', '') $$, '23514', null, 'suspending needs a reason');
select lives_ok($$ select public.platform_set_company_status(tests.v('A6')::uuid, 'active') $$, 'platform admin approves the company');
select is((tests.company(tests.v('A6')::uuid)).status, 'active', 'company is active');
select is(tests.audit('app.company.status_changed', tests.v('A6')::uuid), 1::bigint, 'approval is audited');
select is((select count(*) from public.companies)::int, 0, 'platform admin (not a member) still cannot read company data');

call tests.act_as('a6000000-0000-0000-0000-000000000001');
select is(app.has_permission(tests.v('A6')::uuid, 'clients.view'), true, 'approved company: permissions apply');
select lives_ok($$ insert into public.clients (company_id, name) values (tests.v('A6')::uuid, 'First Client') $$, 'approved company: can add clients');

-- ===========================================================================
-- 4. Staff invitation by link
-- ===========================================================================
select throws_ok($$ select public.create_invitation(tests.v('A6')::uuid, 'staff', 'not-an-email', 'operations_staff') $$,
  '23514', null, 'invitation email is validated');
select throws_ok($$ select public.create_invitation(tests.v('A6')::uuid, 'staff', 'x@a6.test', 'client') $$,
  '23514', null, 'staff invitation cannot use the client role');
select throws_ok($$ select public.create_invitation(tests.v('A6')::uuid, 'staff', 'founder@a6.test', 'accountant') $$,
  '23514', null, 'cannot invite an existing member');
select lives_ok($$ insert into tests.vals values ('T1', public.create_invitation(tests.v('A6')::uuid, 'staff', 'NewHire@a6.test', 'accountant')) $$,
  'admin creates a staff invitation link');
select ok(char_length(tests.v('T1')) = 64, 'token is 64 hex characters');
select is(tests.inv_hash_count(tests.v('T1')), 0::bigint, 'the raw token is not stored');
select is((select count(*) from public.company_invitations where email = 'newhire@a6.test')::int, 1, 'admin sees the invitation (email lower-cased)');
select lives_ok($$ insert into tests.vals values ('T2', public.create_invitation(tests.v('A6')::uuid, 'staff', 'newhire@a6.test', 'operations_staff')) $$,
  're-inviting the same email issues a new link');

call tests.as_anon();
select results_eq($$ select kind, company_name, role_name, state from public.get_invitation(tests.v('T1')) $$,
  $$ values ('staff'::text, 'Founder Freight'::text, 'Accountant'::text, 'revoked'::text) $$, 'the older link is revoked by the re-invite');
select is((select state from public.get_invitation(tests.v('T2'))), 'valid', 'anon can see the current link is valid');
select is((select count(*) from public.get_invitation('nonsense'))::int, 0, 'an unknown token shows nothing');
select throws_ok($$ select public.accept_invitation(tests.v('T2')) $$, '42501', null, 'anon cannot accept');

call tests.act_as('a6000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.accept_invitation(tests.v('T2')) $$, '42501', null, 'a different email cannot accept the link');
select throws_ok($$ select public.accept_invitation(tests.v('T1')) $$, '23514', null, 'a revoked link cannot be accepted');

call tests.act_as('a6000000-0000-0000-0000-000000000004');
select lives_ok($$ select public.accept_invitation(tests.v('T2')) $$, 'the invited person accepts');
select is(tests.role_of('a6000000-0000-0000-0000-000000000004'), 'operations_staff', 'joins with the invited role');
select is(tests.company_of('a6000000-0000-0000-0000-000000000004'), tests.v('A6')::uuid, 'joins the inviting company');
select is(app.has_permission(tests.v('A6')::uuid, 'shipments.view'), true, 'new member has role permissions');
select throws_ok($$ select public.accept_invitation(tests.v('T2')) $$, '23514', null, 'a link can be used once');
select throws_ok($$ select public.create_invitation(tests.v('A6')::uuid, 'staff', 'x@a6.test', 'accountant') $$,
  '42501', null, 'operations staff cannot invite');

-- Other tenants cannot see A6's invitations.
call tests.act_as('b6000000-0000-0000-0000-000000000001');
select is((select count(*) from public.company_invitations)::int, 0, 'other companies do not see the invitations');
select throws_ok($$ select public.create_invitation(tests.v('A6')::uuid, 'staff', 'x@a6.test', 'accountant') $$,
  '42501', null, 'cannot invite into another company');

-- Revocation and expiry
call tests.act_as('a6000000-0000-0000-0000-000000000001');
insert into tests.vals values ('T3', public.create_invitation(tests.v('A6')::uuid, 'staff', 'later@a6.test', 'accountant'));
select lives_ok($$ select public.revoke_invitation((select id from public.company_invitations where email = 'later@a6.test')) $$,
  'admin revokes a link');
call tests.as_anon();
select is((select state from public.get_invitation(tests.v('T3'))), 'revoked', 'revoked link reported');
call tests.act_as('b6000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.revoke_invitation(gen_random_uuid()) $$, 'P0002', null, 'unknown invitation');

call tests.as_postgres();
insert into tests.vals values ('T4', 'f' || repeat('0', 63));
insert into public.company_invitations (company_id, kind, email, role_id, token_hash, expires_at)
select tests.v('A6')::uuid, 'staff', 'old@a6.test', id, app.token_hash(tests.v('T4')), now() - interval '1 day'
from public.roles where key = 'accountant';
call tests.as_anon();
select is((select state from public.get_invitation(tests.v('T4'))), 'expired', 'expired link reported');

-- ===========================================================================
-- 5. Client portal invitation
-- ===========================================================================
call tests.act_as('b6000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.create_invitation('b0b0b0b0-0000-0000-0000-0000000000b6', 'client', 'buyer@client.test', null, 'c6000000-0000-0000-0000-0000000000b1') $$,
  '42501', null, 'operations staff cannot give portal access');
call tests.act_as('b6000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.create_invitation('b0b0b0b0-0000-0000-0000-0000000000b6', 'client', 'buyer@client.test', null, gen_random_uuid()) $$,
  '23514', null, 'client must belong to the company');
select lives_ok($$ insert into tests.vals values ('C1', public.create_invitation('b0b0b0b0-0000-0000-0000-0000000000b6', 'client', 'buyer@client.test', null, 'c6000000-0000-0000-0000-0000000000b1')) $$,
  'admin creates a client portal invitation');
call tests.as_anon();
select results_eq($$ select kind, client_name, state from public.get_invitation(tests.v('C1')) $$,
  $$ values ('client'::text, 'Buyer B1'::text, 'valid'::text) $$, 'client link shows the client name');

call tests.act_as('a6000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.accept_invitation(tests.v('C1')) $$, '42501', null, 'staff email mismatch rejected');

call tests.act_as('a6000000-0000-0000-0000-000000000006');
select lives_ok($$ select public.accept_invitation(tests.v('C1')) $$, 'client contact accepts (email match is case-insensitive)');
select is(tests.portal_client_of('a6000000-0000-0000-0000-000000000006'), 'c6000000-0000-0000-0000-0000000000b1'::uuid, 'portal access to the right client');
select is(app.is_portal_user_of_company('b0b0b0b0-0000-0000-0000-0000000000b6'), true, 'portal user of the company');
select throws_ok($$ select public.create_my_company('Sneaky Co') $$, '23514', null, 'portal users cannot create a company');

call tests.act_as('b6000000-0000-0000-0000-000000000001');
select results_eq($$ select email, status from public.client_portal_accounts('c6000000-0000-0000-0000-0000000000b1') $$,
  $$ values ('Buyer@Client.test'::text, 'active'::text) $$, 'admin sees the client''s portal accounts');
call tests.act_as('b6000000-0000-0000-0000-000000000002');
select is((select count(*) from public.client_portal_accounts('c6000000-0000-0000-0000-0000000000b1'))::int, 0, 'ops staff do not see portal accounts');

-- ===========================================================================
-- 6. Suspension closes everything, including the client portal and invitations
-- ===========================================================================
call tests.act_as('b6000000-0000-0000-0000-000000000001');
insert into tests.vals values ('C2', public.create_invitation('b0b0b0b0-0000-0000-0000-0000000000b6', 'staff', 'pending@b6.test', 'accountant'));
call tests.act_as('a6000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.platform_set_company_status('b0b0b0b0-0000-0000-0000-0000000000b6', 'suspended', 'Unpaid trial') $$,
  'platform admin suspends a company');
call tests.act_as('b6000000-0000-0000-0000-000000000001');
select is(app.has_permission('b0b0b0b0-0000-0000-0000-0000000000b6', 'clients.view'), false, 'suspended: admin loses permissions');
select is((select count(*) from public.clients)::int, 0, 'suspended: clients hidden');
select results_eq($$ select company_status, status_reason from public.my_workspace_status() $$,
  $$ values ('suspended'::text, 'Unpaid trial'::text) $$, 'my_workspace_status shows the reason');
call tests.act_as('a6000000-0000-0000-0000-000000000006');
select is(app.is_portal_user_of_company('b0b0b0b0-0000-0000-0000-0000000000b6'), false, 'suspended: portal access closed');
select is((select count(*) from app.portal_client_ids())::int, 0, 'suspended: no portal clients');
call tests.as_anon();
select is((select state from public.get_invitation(tests.v('C2'))), 'unavailable', 'suspended: links show unavailable');

call tests.act_as('a6000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.platform_set_company_status('b0b0b0b0-0000-0000-0000-0000000000b6', 'active') $$, 'reactivate');
call tests.act_as('b6000000-0000-0000-0000-000000000001');
select is((select count(*) from public.clients)::int, 1, 'reactivated: data is back');
select is((tests.company('b0b0b0b0-0000-0000-0000-0000000000b6')).status_reason, null, 'reason cleared on reactivation');

select * from finish();
rollback;
