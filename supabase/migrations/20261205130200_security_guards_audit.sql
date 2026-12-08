-- CargoFlow Ghana — Phase 1, migration C: security helpers, integrity guards, audit.
--
-- All helpers live in the private `app` schema (not exposed via the Data API),
-- are SECURITY DEFINER with an empty search_path, and are executable only by
-- the `authenticated` role.

-- ===========================================================================
-- 1. Identity helpers used by RLS policies
-- ===========================================================================

-- Active staff membership in a company (and the account itself is active).
create function app.is_company_member(p_company_id uuid)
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
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and p.is_active
  );
$$;

-- Does the signed-in user hold `p_permission` in `p_company_id` via an active membership?
create function app.has_permission(p_company_id uuid, p_permission text)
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
    join public.role_permissions rp on rp.role_id = m.role_id
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and p.is_active
      and rp.permission_key = p_permission
  );
$$;

-- Client records the signed-in portal user may see.
create function app.portal_client_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pu.client_id
  from public.client_portal_users pu
  join public.profiles p on p.id = pu.user_id
  where pu.user_id = (select auth.uid())
    and pu.status = 'active'
    and p.is_active;
$$;

create function app.is_portal_user_of_company(p_company_id uuid)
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
    where pu.company_id = p_company_id
      and pu.user_id = (select auth.uid())
      and pu.status = 'active'
      and p.is_active
  );
$$;

-- Staff colleagues (same company, both active) may see each other's profile.
create function app.shares_company_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members me
    join public.company_members other on other.company_id = me.company_id
    where me.user_id = (select auth.uid())
      and me.status = 'active'
      and other.user_id = p_user_id
  );
$$;

revoke all on function app.is_company_member(uuid) from public, anon;
revoke all on function app.has_permission(uuid, text) from public, anon;
revoke all on function app.portal_client_ids() from public, anon;
revoke all on function app.is_portal_user_of_company(uuid) from public, anon;
revoke all on function app.shares_company_with(uuid) from public, anon;
grant execute on function app.is_company_member(uuid) to authenticated, service_role;
grant execute on function app.has_permission(uuid, text) to authenticated, service_role;
grant execute on function app.portal_client_ids() to authenticated, service_role;
grant execute on function app.is_portal_user_of_company(uuid) to authenticated, service_role;
grant execute on function app.shares_company_with(uuid) to authenticated, service_role;

-- ===========================================================================
-- 2. Profile lifecycle (auth.users → public.profiles)
-- ===========================================================================
create function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 150)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create function app.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function app.sync_profile_email();

-- Users may edit only their own name/phone (column grants add a second layer).
create function app.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    if new.id is distinct from old.id
       or new.email is distinct from old.email
       or new.is_active is distinct from old.is_active then
      raise exception 'Only full_name and phone can be changed on a profile'
        using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function app.guard_profile_update();

-- ===========================================================================
-- 3. Tenant integrity guards
-- ===========================================================================

-- company_id is immutable on every tenant-owned table.
create function app.prevent_company_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.company_id is distinct from old.company_id then
    raise exception 'company_id cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end;
$$;

create trigger company_members_lock_company before update on public.company_members
  for each row execute function app.prevent_company_change();
create trigger clients_lock_company before update on public.clients
  for each row execute function app.prevent_company_change();
create trigger client_contacts_lock_company before update on public.client_contacts
  for each row execute function app.prevent_company_change();
create trigger client_portal_users_lock_company before update on public.client_portal_users
  for each row execute function app.prevent_company_change();
create trigger system_settings_lock_company before update on public.system_settings
  for each row execute function app.prevent_company_change();

-- Staff memberships: never client roles, never portal users, no self-escalation.
create function app.guard_company_member()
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

  -- A user can never grant or change their own membership.
  if v_uid is not null and new.user_id = v_uid
     and (tg_op = 'INSERT' or new.role_id is distinct from old.role_id or new.status is distinct from old.status) then
    raise exception 'You cannot change your own membership' using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

create trigger company_members_guard before insert or update on public.company_members
  for each row execute function app.guard_company_member();

-- A company must always keep at least one active Super Administrator.
create function app.guard_last_super_admin()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_super_admin_role uuid;
  v_uid uuid := (select auth.uid());
begin
  select id into v_super_admin_role from public.roles where key = 'super_admin';

  if old.role_id = v_super_admin_role and old.status = 'active'
     and (tg_op = 'DELETE' or new.role_id <> old.role_id or new.status <> 'active')
     -- Allow cascading company deletion (parent row already gone).
     and exists (select 1 from public.companies where id = old.company_id)
     and not exists (
       select 1 from public.company_members m
       where m.company_id = old.company_id
         and m.id <> old.id
         and m.role_id = v_super_admin_role
         and m.status = 'active'
     ) then
    raise exception 'A company must keep at least one active Super Administrator'
      using errcode = 'check_violation';
  end if;

  -- Users cannot delete their own membership.
  if tg_op = 'DELETE' and v_uid is not null and old.user_id = v_uid then
    raise exception 'You cannot remove your own membership' using errcode = 'insufficient_privilege';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger company_members_last_admin before update or delete on public.company_members
  for each row execute function app.guard_last_super_admin();

-- Portal users: never staff, never re-pointed to another user.
create function app.guard_client_portal_user()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.user_id is distinct from old.user_id then
    if exists (select 1 from public.company_members where user_id = new.user_id) then
      raise exception 'Staff members cannot also be client portal users' using errcode = 'check_violation';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end;
$$;

create trigger client_portal_users_guard before insert or update on public.client_portal_users
  for each row execute function app.guard_client_portal_user();

-- ===========================================================================
-- 4. Audit log: append-only, written only by triggers / audited RPC
-- ===========================================================================
create function app.block_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_logs_no_update_delete before update or delete on public.audit_logs
  for each row execute function app.block_audit_mutation();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function app.block_audit_mutation();

create function app.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_company uuid;
begin
  -- Skip no-op updates (e.g. a trigger that only rewrote updated_at).
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return null;
  end if;

  v_company := case tg_table_name
    when 'companies' then (v_row ->> 'id')::uuid
    else (v_row ->> 'company_id')::uuid
  end;

  insert into public.audit_logs (company_id, actor_id, action, entity_type, entity_id, old_data, new_data)
  values (
    v_company,
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_row ->> 'id',
    v_old,
    v_new
  );
  return null;
end;
$$;

create trigger companies_audit after insert or update or delete on public.companies
  for each row execute function app.audit_row_change();
create trigger company_members_audit after insert or update or delete on public.company_members
  for each row execute function app.audit_row_change();
create trigger clients_audit after insert or update or delete on public.clients
  for each row execute function app.audit_row_change();
create trigger client_contacts_audit after insert or update or delete on public.client_contacts
  for each row execute function app.audit_row_change();
create trigger client_portal_users_audit after insert or update or delete on public.client_portal_users
  for each row execute function app.audit_row_change();
create trigger system_settings_audit after insert or update or delete on public.system_settings
  for each row execute function app.audit_row_change();

-- Application-level events (login, logout, password reset, exports…).
-- The actor is ALWAYS the caller; it cannot be spoofed.
create function public.log_audit_event(
  p_company_id  uuid,
  p_action      text,
  p_entity_type text default null,
  p_entity_id   text default null,
  p_metadata    jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  if p_action is null or p_action !~ '^(auth|app)\.[a-z_]+(\.[a-z_]+)*$' then
    raise exception 'Invalid audit action' using errcode = 'invalid_parameter_value';
  end if;
  if length(coalesce(p_metadata, '{}'::jsonb)::text) > 4000 then
    raise exception 'Audit metadata too large' using errcode = 'invalid_parameter_value';
  end if;
  if p_company_id is not null
     and not (app.is_company_member(p_company_id) or app.is_portal_user_of_company(p_company_id)) then
    raise exception 'Not a member of this company' using errcode = 'insufficient_privilege';
  end if;

  insert into public.audit_logs (company_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_company_id, v_uid, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function public.log_audit_event(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.log_audit_event(uuid, text, text, text, jsonb) to authenticated;

-- ===========================================================================
-- 5. Company defaults (system settings) created with every new company
-- ===========================================================================
create function app.seed_company_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.system_settings (company_id, key, value) values
    (new.id, 'currency', jsonb_build_object('base', new.base_currency, 'supported', jsonb_build_array('GHS', 'USD'))),
    (new.id, 'locale', jsonb_build_object('timezone', 'Africa/Accra', 'country', 'GH'))
  on conflict (company_id, key) do nothing;
  return new;
end;
$$;

create trigger companies_seed_defaults
  after insert on public.companies
  for each row execute function app.seed_company_defaults();
