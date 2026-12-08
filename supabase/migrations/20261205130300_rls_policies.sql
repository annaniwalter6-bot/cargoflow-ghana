-- CargoFlow Ghana — Phase 1, migration D: Row Level Security policies and grants.
--
-- Principles
--  * Deny by default; every policy targets `authenticated` only.
--  * Staff access is decided by (company, permission) via app.has_permission().
--  * Client (portal) access is limited to their linked client records.
--  * Writes to profiles are limited to the owner's name/phone (column grants).
--  * audit_logs is read-only to the API; rows are written by triggers.

-- ---------------------------------------------------------------------------
-- Table privileges (RLS still applies on top of these)
-- ---------------------------------------------------------------------------
revoke all on public.companies, public.profiles, public.roles, public.permissions,
  public.role_permissions, public.company_members, public.clients, public.client_contacts,
  public.client_portal_users, public.audit_logs, public.system_settings from authenticated;

grant select, update on public.companies to authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant select on public.roles, public.permissions, public.role_permissions to authenticated;
grant select, insert, update, delete on public.company_members to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.client_contacts to authenticated;
grant select, insert, update, delete on public.client_portal_users to authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert, update, delete on public.system_settings to authenticated;

-- ---------------------------------------------------------------------------
-- companies
-- ---------------------------------------------------------------------------
create policy companies_select on public.companies
  for select to authenticated
  using (app.is_company_member(id) or app.is_portal_user_of_company(id));

create policy companies_update on public.companies
  for update to authenticated
  using (app.has_permission(id, 'company.manage'))
  with check (app.has_permission(id, 'company.manage'));

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or app.shares_company_with(id));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- RBAC catalogue (read-only reference data)
-- ---------------------------------------------------------------------------
create policy roles_select on public.roles
  for select to authenticated using (true);
create policy permissions_select on public.permissions
  for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- company_members
-- ---------------------------------------------------------------------------
create policy company_members_select on public.company_members
  for select to authenticated
  using (user_id = (select auth.uid()) or app.has_permission(company_id, 'members.view'));

create policy company_members_insert on public.company_members
  for insert to authenticated
  with check (app.has_permission(company_id, 'members.manage'));

create policy company_members_update on public.company_members
  for update to authenticated
  using (app.has_permission(company_id, 'members.manage'))
  with check (app.has_permission(company_id, 'members.manage'));

create policy company_members_delete on public.company_members
  for delete to authenticated
  using (app.has_permission(company_id, 'members.manage'));

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------
create policy clients_select on public.clients
  for select to authenticated
  using (
    app.has_permission(company_id, 'clients.view')
    or id in (select app.portal_client_ids())
  );

create policy clients_insert on public.clients
  for insert to authenticated
  with check (app.has_permission(company_id, 'clients.create'));

create policy clients_update on public.clients
  for update to authenticated
  using (app.has_permission(company_id, 'clients.update'))
  with check (app.has_permission(company_id, 'clients.update'));

create policy clients_delete on public.clients
  for delete to authenticated
  using (app.has_permission(company_id, 'clients.delete'));

-- ---------------------------------------------------------------------------
-- client_contacts
-- ---------------------------------------------------------------------------
create policy client_contacts_select on public.client_contacts
  for select to authenticated
  using (
    app.has_permission(company_id, 'clients.view')
    or client_id in (select app.portal_client_ids())
  );

create policy client_contacts_insert on public.client_contacts
  for insert to authenticated
  with check (
    app.has_permission(company_id, 'clients.create') or app.has_permission(company_id, 'clients.update')
  );

create policy client_contacts_update on public.client_contacts
  for update to authenticated
  using (app.has_permission(company_id, 'clients.update'))
  with check (app.has_permission(company_id, 'clients.update'));

create policy client_contacts_delete on public.client_contacts
  for delete to authenticated
  using (app.has_permission(company_id, 'clients.update'));

-- ---------------------------------------------------------------------------
-- client_portal_users
-- ---------------------------------------------------------------------------
create policy client_portal_users_select on public.client_portal_users
  for select to authenticated
  using (user_id = (select auth.uid()) or app.has_permission(company_id, 'clients.portal_manage'));

create policy client_portal_users_insert on public.client_portal_users
  for insert to authenticated
  with check (app.has_permission(company_id, 'clients.portal_manage'));

create policy client_portal_users_update on public.client_portal_users
  for update to authenticated
  using (app.has_permission(company_id, 'clients.portal_manage'))
  with check (app.has_permission(company_id, 'clients.portal_manage'));

create policy client_portal_users_delete on public.client_portal_users
  for delete to authenticated
  using (app.has_permission(company_id, 'clients.portal_manage'));

-- ---------------------------------------------------------------------------
-- audit_logs (read-only)
-- ---------------------------------------------------------------------------
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (company_id is not null and app.has_permission(company_id, 'audit.view'));

-- ---------------------------------------------------------------------------
-- system_settings
-- ---------------------------------------------------------------------------
create policy system_settings_select on public.system_settings
  for select to authenticated
  using (app.has_permission(company_id, 'settings.view'));

create policy system_settings_insert on public.system_settings
  for insert to authenticated
  with check (app.has_permission(company_id, 'settings.manage'));

create policy system_settings_update on public.system_settings
  for update to authenticated
  using (app.has_permission(company_id, 'settings.manage'))
  with check (app.has_permission(company_id, 'settings.manage'));

create policy system_settings_delete on public.system_settings
  for delete to authenticated
  using (app.has_permission(company_id, 'settings.manage'));
