-- CargoFlow Ghana — Phase 1, migration B: RBAC catalogue.
--
-- The seed below is GENERATED from src/lib/auth/rbac-catalogue.ts via
-- scripts/gen-rbac-sql.mjs. A unit test (src/lib/auth/rbac-catalogue.test.ts)
-- fails if this seed and the TypeScript catalogue differ. To change
-- roles/permissions, add a NEW migration (never edit an applied one) and
-- update the catalogue.

-- Financial permissions may only ever be granted to roles flagged
-- can_hold_financial (Super Administrator, Managing Director, Accountant).
-- Enforced in the database so no code path or manual SQL can bypass it.
-- Created BEFORE the seed so the seed itself is validated by it.
create function app.guard_financial_role_permission()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_financial boolean;
  v_allowed   boolean;
begin
  select is_financial into v_financial from public.permissions where key = new.permission_key;
  select can_hold_financial into v_allowed from public.roles where id = new.role_id;
  if coalesce(v_financial, false) and not coalesce(v_allowed, false) then
    raise exception 'Financial permission % cannot be granted to this role', new.permission_key
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger role_permissions_guard_financial
  before insert or update on public.role_permissions
  for each row execute function app.guard_financial_role_permission();

-- Prevent un-flagging a role that already holds financial permissions.
create function app.guard_role_financial_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.can_hold_financial and not new.can_hold_financial and exists (
    select 1 from public.role_permissions rp
    join public.permissions p on p.key = rp.permission_key
    where rp.role_id = new.id and p.is_financial
  ) then
    raise exception 'Role still holds financial permissions' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger roles_guard_financial_flag
  before update on public.roles
  for each row execute function app.guard_role_financial_flag();

insert into public.roles (key, name, description, is_client, can_hold_financial, sort_order) values
  ('super_admin', 'Super Administrator', 'Full control of the company workspace, users and settings.', false, true, 10),
  ('managing_director', 'Managing Director', 'Company oversight, financial access and invoice approval.', false, true, 20),
  ('accountant', 'Accountant', 'Finance, ledger and invoice drafting. Cannot approve invoices.', false, true, 30),
  ('operations_manager', 'Operations Manager', 'Runs shipments, documents and tasks. No financial access.', false, false, 40),
  ('export_officer', 'Export Officer', 'Handles export shipments.', false, false, 50),
  ('import_officer', 'Import Officer', 'Handles import shipments.', false, false, 60),
  ('documentation_officer', 'Documentation Officer', 'Prepares and manages shipment documents.', false, false, 70),
  ('operations_staff', 'Operations Staff', 'Read-mostly operational access.', false, false, 80),
  ('client', 'Client', 'Customer portal user. Sees only their own client records.', true, false, 90);

insert into public.permissions (key, description, category, is_financial) values
  ('company.view', 'View company profile', 'company', false),
  ('company.manage', 'Edit company profile', 'company', false),
  ('members.view', 'View staff members and their roles', 'members', false),
  ('members.manage', 'Add, change or suspend staff memberships', 'members', false),
  ('clients.view', 'View client records and contacts', 'clients', false),
  ('clients.create', 'Create client records', 'clients', false),
  ('clients.update', 'Edit client records and contacts', 'clients', false),
  ('clients.delete', 'Delete client records', 'clients', false),
  ('clients.portal_manage', 'Grant or revoke client portal access', 'clients', false),
  ('settings.view', 'View system settings', 'settings', false),
  ('settings.manage', 'Change system settings', 'settings', false),
  ('audit.view', 'View the audit log', 'audit', false),
  ('shipments.view', 'View shipments', 'operations', false),
  ('shipments.create', 'Create shipments', 'operations', false),
  ('shipments.update', 'Edit shipments', 'operations', false),
  ('documents.view', 'View shipment documents', 'operations', false),
  ('documents.manage', 'Upload and manage shipment documents', 'operations', false),
  ('tasks.view', 'View tasks', 'operations', false),
  ('tasks.manage', 'Create and assign tasks', 'operations', false),
  ('reports.operational.view', 'View operational reports', 'operations', false),
  ('finance.view', 'View the financial ledger and transactions', 'finance', true),
  ('finance.manage', 'Record expenses, receipts and disbursements', 'finance', true),
  ('invoices.view', 'View invoices', 'finance', true),
  ('invoices.draft', 'Draft invoices', 'finance', true),
  ('invoices.approve', 'Approve and issue invoices', 'finance', true),
  ('reports.financial.view', 'View financial and profitability reports', 'finance', true);

insert into public.role_permissions (role_id, permission_key)
select r.id, v.permission_key from (values
  ('super_admin', 'company.view'),
  ('super_admin', 'company.manage'),
  ('super_admin', 'members.view'),
  ('super_admin', 'members.manage'),
  ('super_admin', 'clients.view'),
  ('super_admin', 'clients.create'),
  ('super_admin', 'clients.update'),
  ('super_admin', 'clients.delete'),
  ('super_admin', 'clients.portal_manage'),
  ('super_admin', 'settings.view'),
  ('super_admin', 'settings.manage'),
  ('super_admin', 'audit.view'),
  ('super_admin', 'shipments.view'),
  ('super_admin', 'shipments.create'),
  ('super_admin', 'shipments.update'),
  ('super_admin', 'documents.view'),
  ('super_admin', 'documents.manage'),
  ('super_admin', 'tasks.view'),
  ('super_admin', 'tasks.manage'),
  ('super_admin', 'reports.operational.view'),
  ('super_admin', 'finance.view'),
  ('super_admin', 'finance.manage'),
  ('super_admin', 'invoices.view'),
  ('super_admin', 'invoices.draft'),
  ('super_admin', 'invoices.approve'),
  ('super_admin', 'reports.financial.view'),
  ('managing_director', 'company.view'),
  ('managing_director', 'members.view'),
  ('managing_director', 'clients.view'),
  ('managing_director', 'clients.create'),
  ('managing_director', 'clients.update'),
  ('managing_director', 'settings.view'),
  ('managing_director', 'audit.view'),
  ('managing_director', 'shipments.view'),
  ('managing_director', 'shipments.create'),
  ('managing_director', 'shipments.update'),
  ('managing_director', 'documents.view'),
  ('managing_director', 'documents.manage'),
  ('managing_director', 'tasks.view'),
  ('managing_director', 'tasks.manage'),
  ('managing_director', 'reports.operational.view'),
  ('managing_director', 'finance.view'),
  ('managing_director', 'finance.manage'),
  ('managing_director', 'invoices.view'),
  ('managing_director', 'invoices.draft'),
  ('managing_director', 'invoices.approve'),
  ('managing_director', 'reports.financial.view'),
  ('accountant', 'company.view'),
  ('accountant', 'clients.view'),
  ('accountant', 'shipments.view'),
  ('accountant', 'documents.view'),
  ('accountant', 'reports.operational.view'),
  ('accountant', 'finance.view'),
  ('accountant', 'finance.manage'),
  ('accountant', 'invoices.view'),
  ('accountant', 'invoices.draft'),
  ('accountant', 'reports.financial.view'),
  ('operations_manager', 'company.view'),
  ('operations_manager', 'members.view'),
  ('operations_manager', 'clients.view'),
  ('operations_manager', 'clients.create'),
  ('operations_manager', 'clients.update'),
  ('operations_manager', 'clients.portal_manage'),
  ('operations_manager', 'settings.view'),
  ('operations_manager', 'shipments.view'),
  ('operations_manager', 'shipments.create'),
  ('operations_manager', 'shipments.update'),
  ('operations_manager', 'documents.view'),
  ('operations_manager', 'documents.manage'),
  ('operations_manager', 'tasks.view'),
  ('operations_manager', 'tasks.manage'),
  ('operations_manager', 'reports.operational.view'),
  ('export_officer', 'company.view'),
  ('export_officer', 'clients.view'),
  ('export_officer', 'shipments.view'),
  ('export_officer', 'shipments.create'),
  ('export_officer', 'shipments.update'),
  ('export_officer', 'documents.view'),
  ('export_officer', 'documents.manage'),
  ('export_officer', 'tasks.view'),
  ('import_officer', 'company.view'),
  ('import_officer', 'clients.view'),
  ('import_officer', 'shipments.view'),
  ('import_officer', 'shipments.create'),
  ('import_officer', 'shipments.update'),
  ('import_officer', 'documents.view'),
  ('import_officer', 'documents.manage'),
  ('import_officer', 'tasks.view'),
  ('documentation_officer', 'company.view'),
  ('documentation_officer', 'clients.view'),
  ('documentation_officer', 'shipments.view'),
  ('documentation_officer', 'documents.view'),
  ('documentation_officer', 'documents.manage'),
  ('documentation_officer', 'tasks.view'),
  ('operations_staff', 'company.view'),
  ('operations_staff', 'clients.view'),
  ('operations_staff', 'shipments.view'),
  ('operations_staff', 'documents.view'),
  ('operations_staff', 'tasks.view')
) as v(role_key, permission_key) join public.roles r on r.key = v.role_key;
