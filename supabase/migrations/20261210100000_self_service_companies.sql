-- Phase 6: self-service companies (owner decisions 2026-12-09).
--
--  * Anyone with a verified email can sign up and create ONE company; it starts
--    'pending' and only becomes usable when a platform administrator (the
--    CargoFlow owner) approves it. Platform admins can also suspend companies.
--  * A company that is not 'active' grants nothing: has_permission(),
--    is_company_member() and the portal helpers all require an active company,
--    so every RLS policy and RPC built on them closes automatically.
--  * Staff and client-portal invitations are shareable links: a random token is
--    returned ONCE to the inviter and only its SHA-256 hash is stored. The
--    invitee must sign in with the invited email address to accept.
--  * Billing is out of scope (later phase).

-- ===========================================================================
-- 1. Company status
-- ===========================================================================
alter table public.companies
  add column status            text not null default 'active' check (status in ('pending', 'active', 'suspended')),
  add column status_reason     text check (status_reason is null or char_length(status_reason) <= 500),
  add column status_changed_at timestamptz,
  add column created_by        uuid references public.profiles (id) on delete set null;
comment on column public.companies.status is 'pending = signed up, awaiting platform approval; suspended = blocked by the platform.';

-- Company admins may edit their profile but never its status or creator.
revoke update on public.companies from authenticated;
grant update (name, legal_name, tin, email, phone, address, base_currency) on public.companies to authenticated;

create function app.companies_status_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.status is distinct from old.status
      or new.status_reason is distinct from old.status_reason
      or new.status_changed_at is distinct from old.status_changed_at
      or new.created_by is distinct from old.created_by)
     and (select auth.uid()) is not null
     and coalesce(current_setting('app.platform_rpc', true), '') <> 'on' then
    raise exception 'Company status can only be changed by the platform' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger companies_status_guard before update on public.companies
  for each row execute function app.companies_status_guard();

create function app.is_company_active(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from public.companies where id = p_company_id and status = 'active') $$;

-- Core helpers now also require an active company.
create or replace function app.is_company_member(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members m
    join public.profiles p on p.id = m.user_id
    join public.companies c on c.id = m.company_id
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and p.is_active
      and c.status = 'active'
  );
$$;

create or replace function app.has_permission(p_company_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members m
    join public.profiles p on p.id = m.user_id
    join public.companies c on c.id = m.company_id
    join public.role_permissions rp on rp.role_id = m.role_id
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and p.is_active
      and c.status = 'active'
      and rp.permission_key = p_permission
  );
$$;

create or replace function app.portal_client_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pu.client_id
  from public.client_portal_users pu
  join public.profiles p on p.id = pu.user_id
  join public.companies c on c.id = pu.company_id
  where pu.user_id = (select auth.uid())
    and pu.status = 'active'
    and p.is_active
    and c.status = 'active';
$$;

create or replace function app.is_portal_user_of_company(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_portal_users pu
    join public.profiles p on p.id = pu.user_id
    join public.companies c on c.id = pu.company_id
    where pu.company_id = p_company_id
      and pu.user_id = (select auth.uid())
      and pu.status = 'active'
      and p.is_active
      and c.status = 'active'
  );
$$;

-- Memberships created by the sign-up and invitation RPCs are for the caller
-- themselves; the self-grant guard allows them only inside those RPCs.
create or replace function app.guard_company_member()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_is_client boolean;
  v_uid uuid := (select auth.uid());
begin
  select is_client into v_is_client from public.roles where id = new.role_id;
  if coalesce(v_is_client, false) then
    raise exception 'Client role cannot be used for staff membership' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' or new.user_id is distinct from old.user_id then
    if exists (select 1 from public.client_portal_users where user_id = new.user_id) then
      raise exception 'Portal (client) users cannot also be staff members' using errcode = 'check_violation';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;

  -- A user can never grant or change their own membership (except the
  -- controlled sign-up / invitation acceptance RPCs below, on INSERT only).
  if v_uid is not null and new.user_id = v_uid
     and (tg_op = 'INSERT' or new.role_id is distinct from old.role_id or new.status is distinct from old.status)
     and not (tg_op = 'INSERT' and coalesce(current_setting('app.membership_rpc', true), '') = 'on') then
    raise exception 'You cannot change your own membership' using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

-- ===========================================================================
-- 2. Platform administrators (the CargoFlow owner's accounts)
-- ===========================================================================
create table public.platform_admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.platform_admins is 'CargoFlow platform operators. Managed by the database owner only.';
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create function app.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins a join public.profiles p on p.id = a.user_id
    where a.user_id = (select auth.uid()) and p.is_active
  );
$$;

create function public.am_i_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select app.is_platform_admin() $$;

-- ===========================================================================
-- 3. Sign-up: create my company
-- ===========================================================================
create function app.email_confirmed(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null) $$;

create function public.create_my_company(
  p_name    text,
  p_phone   text default null,
  p_address text default null,
  p_tin     text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_company uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and is_active) then
    raise exception 'Your account is not active' using errcode = 'insufficient_privilege';
  end if;
  if not app.email_confirmed(v_uid) then
    raise exception 'Please confirm your email address first' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.company_members where user_id = v_uid)
     or exists (select 1 from public.client_portal_users where user_id = v_uid)
     or exists (select 1 from public.companies where created_by = v_uid) then
    raise exception 'Your account already belongs to a company' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 200 then
    raise exception 'Enter your company name (2 to 200 characters)' using errcode = 'check_violation';
  end if;

  insert into public.companies (name, phone, address, tin, status, status_changed_at, created_by)
  values (btrim(p_name), nullif(btrim(p_phone), ''), nullif(btrim(p_address), ''), nullif(btrim(p_tin), ''),
          'pending', now(), v_uid)
  returning id into v_company;

  perform set_config('app.membership_rpc', 'on', true);
  insert into public.company_members (company_id, user_id, role_id)
  select v_company, v_uid, r.id from public.roles r where r.key = 'super_admin';
  perform set_config('app.membership_rpc', 'off', true);

  insert into public.audit_logs (company_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_company, v_uid, 'app.company.signed_up', 'companies', v_company::text, jsonb_build_object('name', btrim(p_name)));
  return v_company;
end;
$$;

-- Where does the signed-in staff user stand? (Works while the company is pending/suspended.)
create function public.my_workspace_status()
returns table (company_id uuid, company_name text, company_status text, status_reason text, membership_status text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.status, c.status_reason, m.status
  from public.company_members m
  join public.companies c on c.id = m.company_id
  where m.user_id = (select auth.uid())
  order by m.created_at
  limit 1;
$$;

-- ===========================================================================
-- 4. Invitations (shareable links)
-- ===========================================================================
create table public.company_invitations (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  kind        text not null check (kind in ('staff', 'client')),
  email       text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_id     uuid references public.roles (id),
  client_id   uuid,
  token_hash  text not null unique,
  invited_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at  timestamptz,
  foreign key (client_id, company_id) references public.clients (id, company_id) on delete cascade,
  check ((kind = 'staff' and role_id is not null and client_id is null) or (kind = 'client' and client_id is not null and role_id is null))
);
comment on table public.company_invitations is 'Shareable invitation links. Only the SHA-256 of the token is stored.';
create index company_invitations_company_idx on public.company_invitations (company_id, kind, created_at desc);
create trigger company_invitations_audit after insert or update or delete on public.company_invitations
  for each row execute function app.audit_row_change();

create function app.token_hash(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$ select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') $$;

create function public.create_invitation(
  p_company_id uuid,
  p_kind       text,
  p_email      text,
  p_role_key   text default null,
  p_client_id  uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_role public.roles;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Enter a valid email address' using errcode = 'check_violation';
  end if;

  if p_kind = 'staff' then
    if not app.has_permission(p_company_id, 'members.manage') then
      raise exception 'You do not have permission to invite staff' using errcode = 'insufficient_privilege';
    end if;
    select * into v_role from public.roles where key = p_role_key;
    if not found or v_role.is_client then
      raise exception 'Choose a staff role' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.company_members m join public.profiles p on p.id = m.user_id
               where m.company_id = p_company_id and lower(p.email) = v_email) then
      raise exception 'This person is already a member of your company' using errcode = 'check_violation';
    end if;
    update public.company_invitations set revoked_at = now()
     where company_id = p_company_id and kind = 'staff' and lower(email) = v_email
       and accepted_at is null and revoked_at is null;
    insert into public.company_invitations (company_id, kind, email, role_id, token_hash, invited_by)
    values (p_company_id, 'staff', v_email, v_role.id, app.token_hash(v_token), v_uid);
  elsif p_kind = 'client' then
    if not app.has_permission(p_company_id, 'clients.portal_manage') then
      raise exception 'You do not have permission to give clients portal access' using errcode = 'insufficient_privilege';
    end if;
    if not exists (select 1 from public.clients where id = p_client_id and company_id = p_company_id and status = 'active') then
      raise exception 'Choose an active client of your company' using errcode = 'check_violation';
    end if;
    update public.company_invitations set revoked_at = now()
     where company_id = p_company_id and kind = 'client' and client_id = p_client_id and lower(email) = v_email
       and accepted_at is null and revoked_at is null;
    insert into public.company_invitations (company_id, kind, email, client_id, token_hash, invited_by)
    values (p_company_id, 'client', v_email, p_client_id, app.token_hash(v_token), v_uid);
  else
    raise exception 'Unknown invitation type' using errcode = 'invalid_parameter_value';
  end if;
  return v_token;
end;
$$;

-- What does this link invite to? (Safe to show before sign-in: needs the secret token.)
create function public.get_invitation(p_token text)
returns table (kind text, company_name text, role_name text, client_name text, email text, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.kind, c.name, r.name, cl.name, i.email,
         case
           when i.accepted_at is not null then 'accepted'
           when i.revoked_at is not null then 'revoked'
           when i.expires_at < now() then 'expired'
           when c.status <> 'active' then 'unavailable'
           else 'valid'
         end
  from public.company_invitations i
  join public.companies c on c.id = i.company_id
  left join public.roles r on r.id = i.role_id
  left join public.clients cl on cl.id = i.client_id
  where i.token_hash = app.token_hash(p_token);
$$;

create function public.accept_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.company_invitations;
  v_email text;
begin
  if v_uid is null then
    raise exception 'Sign in to accept the invitation' using errcode = 'insufficient_privilege';
  end if;
  select * into v_inv from public.company_invitations where token_hash = app.token_hash(p_token) for update;
  if not found then
    raise exception 'This invitation link is not valid' using errcode = 'no_data_found';
  end if;
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null or v_inv.expires_at < now() then
    raise exception 'This invitation link has expired or was already used. Ask for a new one.' using errcode = 'check_violation';
  end if;
  if not app.is_company_active(v_inv.company_id) then
    raise exception 'This company is not active at the moment' using errcode = 'check_violation';
  end if;
  select lower(p.email) into v_email from public.profiles p where p.id = v_uid and p.is_active;
  if v_email is null or not app.email_confirmed(v_uid) then
    raise exception 'Please confirm your email address first' using errcode = 'insufficient_privilege';
  end if;
  if v_email <> lower(v_inv.email) then
    raise exception 'This invitation was sent to a different email address. Sign in with %.', v_inv.email
      using errcode = 'insufficient_privilege';
  end if;

  if v_inv.kind = 'staff' then
    if exists (select 1 from public.company_members where user_id = v_uid)
       or exists (select 1 from public.client_portal_users where user_id = v_uid) then
      raise exception 'Your account already belongs to a company' using errcode = 'check_violation';
    end if;
    perform set_config('app.membership_rpc', 'on', true);
    insert into public.company_members (company_id, user_id, role_id, invited_by)
    values (v_inv.company_id, v_uid, v_inv.role_id, v_inv.invited_by);
    perform set_config('app.membership_rpc', 'off', true);
  else
    if exists (select 1 from public.company_members where user_id = v_uid) then
      raise exception 'Staff accounts cannot be client portal users' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.client_portal_users where user_id = v_uid and company_id <> v_inv.company_id) then
      raise exception 'Your account already belongs to another company' using errcode = 'check_violation';
    end if;
    insert into public.client_portal_users (company_id, client_id, user_id, created_by)
    values (v_inv.company_id, v_inv.client_id, v_uid, v_inv.invited_by)
    on conflict (client_id, user_id) do update set status = 'active';
  end if;

  update public.company_invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;
  return jsonb_build_object('kind', v_inv.kind, 'company_id', v_inv.company_id);
end;
$$;

create function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.company_invitations;
begin
  select * into v_inv from public.company_invitations where id = p_invitation_id for update;
  if not found
     or not app.has_permission(v_inv.company_id, case v_inv.kind when 'staff' then 'members.manage' else 'clients.portal_manage' end) then
    raise exception 'Invitation not found' using errcode = 'no_data_found';
  end if;
  if v_inv.accepted_at is null and v_inv.revoked_at is null then
    update public.company_invitations set revoked_at = now() where id = p_invitation_id;
  end if;
end;
$$;

-- Portal accounts of a client (emails are not otherwise visible to staff).
create function public.client_portal_accounts(p_client_id uuid)
returns table (portal_user_id uuid, email text, full_name text, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select pu.id, p.email, p.full_name, pu.status, pu.created_at
  from public.client_portal_users pu
  join public.profiles p on p.id = pu.user_id
  where pu.client_id = p_client_id
    and app.has_permission(pu.company_id, 'clients.portal_manage')
  order by pu.created_at;
$$;

-- ===========================================================================
-- 5. Platform console
-- ===========================================================================
create function public.platform_companies()
returns table (
  id uuid, name text, status text, status_reason text, status_changed_at timestamptz, created_at timestamptz,
  creator_email text, creator_name text, phone text, staff_count bigint, client_count bigint, shipment_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Platform administrators only' using errcode = 'insufficient_privilege';
  end if;
  return query
  select c.id, c.name, c.status, c.status_reason, c.status_changed_at, c.created_at,
         p.email, p.full_name, c.phone,
         (select count(*) from public.company_members m where m.company_id = c.id and m.status = 'active'),
         (select count(*) from public.clients cl where cl.company_id = c.id),
         (select count(*) from public.shipments s where s.company_id = c.id)
  from public.companies c
  left join public.profiles p on p.id = c.created_by
  order by case c.status when 'pending' then 0 when 'active' then 1 else 2 end, c.created_at desc;
end;
$$;

create function public.platform_set_company_status(p_company_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  if not app.is_platform_admin() then
    raise exception 'Platform administrators only' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Status must be active or suspended' using errcode = 'invalid_parameter_value';
  end if;
  if p_status = 'suspended' and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason for suspending the company' using errcode = 'check_violation';
  end if;
  select status into v_old from public.companies where id = p_company_id for update;
  if not found then
    raise exception 'Company not found' using errcode = 'no_data_found';
  end if;
  perform set_config('app.platform_rpc', 'on', true);
  update public.companies
     set status = p_status, status_reason = nullif(btrim(p_reason), ''), status_changed_at = now()
   where id = p_company_id;
  perform set_config('app.platform_rpc', 'off', true);
  insert into public.audit_logs (company_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_company_id, (select auth.uid()), 'app.company.status_changed', 'companies', p_company_id::text,
          jsonb_build_object('from', v_old, 'to', p_status, 'reason', nullif(btrim(p_reason), '')));
end;
$$;

-- ===========================================================================
-- 6. Privileges and RLS
-- ===========================================================================
revoke all on function app.companies_status_guard(), app.is_company_active(uuid), app.is_platform_admin(),
  app.email_confirmed(uuid), app.token_hash(text) from public, anon;
grant execute on function app.is_company_active(uuid), app.is_platform_admin(), app.token_hash(text) to authenticated, service_role;

revoke all on function
  public.am_i_platform_admin(), public.create_my_company(text, text, text, text), public.my_workspace_status(),
  public.create_invitation(uuid, text, text, text, uuid), public.get_invitation(text), public.accept_invitation(text),
  public.revoke_invitation(uuid), public.client_portal_accounts(uuid), public.platform_companies(),
  public.platform_set_company_status(uuid, text, text)
from public, anon;
grant execute on function
  public.am_i_platform_admin(), public.create_my_company(text, text, text, text), public.my_workspace_status(),
  public.create_invitation(uuid, text, text, text, uuid), public.get_invitation(text), public.accept_invitation(text),
  public.revoke_invitation(uuid), public.client_portal_accounts(uuid), public.platform_companies(),
  public.platform_set_company_status(uuid, text, text)
to authenticated;
-- The invitation page shows what a link is for before the person signs in.
grant execute on function public.get_invitation(text) to anon;

alter table public.company_invitations enable row level security;
revoke all on public.company_invitations from anon, authenticated;
grant select (id, company_id, kind, email, role_id, client_id, invited_by, created_at, expires_at, accepted_at, accepted_by, revoked_at)
  on public.company_invitations to authenticated;
create policy company_invitations_select on public.company_invitations
  for select to authenticated
  using (case kind when 'staff' then app.has_permission(company_id, 'members.view')
                   else app.has_permission(company_id, 'clients.portal_manage') end);
