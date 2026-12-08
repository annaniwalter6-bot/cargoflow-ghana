-- CargoFlow Ghana — Phase 1, migration A: core tenancy tables.
--
-- Every company-owned table carries company_id from day one. RLS policies,
-- guard triggers and the RBAC seed follow in subsequent migrations. RLS is
-- enabled on every table here (deny-by-default until policies are created).

-- ---------------------------------------------------------------------------
-- Companies (tenants)
-- ---------------------------------------------------------------------------
create table public.companies (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 2 and 200),
  legal_name    text check (legal_name is null or char_length(legal_name) <= 250),
  tin           text check (tin is null or char_length(tin) <= 40),
  email         text check (email is null or char_length(email) <= 254),
  phone         text check (phone is null or char_length(phone) <= 40),
  address       text check (address is null or char_length(address) <= 500),
  base_currency char(3) not null default 'GHS' check (base_currency in ('GHS', 'USD')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.companies is 'Tenant record. One row per freight forwarding company.';

-- ---------------------------------------------------------------------------
-- User profiles (1:1 with auth.users, created by trigger)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null default '',
  full_name  text not null default '' check (char_length(full_name) <= 150),
  phone      text check (phone is null or char_length(phone) <= 40),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Application profile for each auth user. is_active=false disables all access.';

-- ---------------------------------------------------------------------------
-- RBAC catalogue (global, seeded by migration; not tenant data)
-- ---------------------------------------------------------------------------
create table public.roles (
  id                 uuid primary key default gen_random_uuid(),
  key                text not null unique check (key ~ '^[a-z][a-z_]*$'),
  name               text not null,
  description        text not null default '',
  is_client          boolean not null default false,
  can_hold_financial boolean not null default false,
  sort_order         smallint not null default 100,
  created_at         timestamptz not null default now()
);
comment on column public.roles.is_client is 'Portal role. Never a company member; isolated from staff accounts.';
comment on column public.roles.can_hold_financial is 'Only roles with this flag may be granted is_financial permissions (enforced by trigger).';

create table public.permissions (
  key          text primary key check (key ~ '^[a-z_]+(\.[a-z_]+)+$'),
  description  text not null,
  category     text not null,
  is_financial boolean not null default false
);

create table public.role_permissions (
  role_id        uuid not null references public.roles (id) on delete cascade,
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (role_id, permission_key)
);

-- ---------------------------------------------------------------------------
-- Staff memberships (user ↔ company ↔ role)
-- ---------------------------------------------------------------------------
create table public.company_members (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role_id    uuid not null references public.roles (id),
  status     text not null default 'active' check (status in ('active', 'suspended')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index company_members_user_idx on public.company_members (user_id);

-- ---------------------------------------------------------------------------
-- Clients, contacts and portal links
-- ---------------------------------------------------------------------------
create table public.clients (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  client_code text check (client_code is null or char_length(client_code) between 1 and 30),
  name        text not null check (char_length(btrim(name)) between 2 and 200),
  client_type text not null default 'both' check (client_type in ('importer', 'exporter', 'both')),
  tin         text check (tin is null or char_length(tin) <= 40),
  email       text check (email is null or char_length(email) <= 254),
  phone       text check (phone is null or char_length(phone) <= 40),
  address     text check (address is null or char_length(address) <= 500),
  notes       text check (notes is null or char_length(notes) <= 2000),
  status      text not null default 'active' check (status in ('active', 'inactive')),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Target for composite FKs so child rows can never point at another tenant's client.
  unique (id, company_id)
);
create unique index clients_company_code_uidx on public.clients (company_id, client_code) where client_code is not null;
create index clients_company_name_idx on public.clients (company_id, lower(name));

create table public.client_contacts (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  client_id  uuid not null,
  full_name  text not null check (char_length(btrim(full_name)) between 2 and 150),
  job_title  text check (job_title is null or char_length(job_title) <= 100),
  email      text check (email is null or char_length(email) <= 254),
  phone      text check (phone is null or char_length(phone) <= 40),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id) on delete cascade,
  unique (id, company_id)
);
create index client_contacts_client_idx on public.client_contacts (client_id);
create unique index client_contacts_one_primary_uidx on public.client_contacts (client_id) where is_primary;

create table public.client_portal_users (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  client_id  uuid not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  contact_id uuid,
  status     text not null default 'active' check (status in ('active', 'suspended')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id) on delete cascade,
  foreign key (contact_id, company_id) references public.client_contacts (id, company_id) on delete set null (contact_id),
  unique (client_id, user_id)
);
create index client_portal_users_user_idx on public.client_portal_users (user_id);

-- ---------------------------------------------------------------------------
-- Audit log (append-only; see guard migration) and system settings
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  -- Deliberately NO foreign keys: audit rows must outlive the rows they describe.
  company_id  uuid,
  actor_id    uuid,
  action      text not null,
  entity_type text,
  entity_id   text,
  old_data    jsonb,
  new_data    jsonb,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_company_created_idx on public.audit_logs (company_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

create table public.system_settings (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  key        text not null check (key ~ '^[a-z][a-z0-9_.]*$'),
  value      jsonb not null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, key)
);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create trigger companies_set_updated_at before update on public.companies
  for each row execute function app.set_updated_at();
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function app.set_updated_at();
create trigger company_members_set_updated_at before update on public.company_members
  for each row execute function app.set_updated_at();
create trigger clients_set_updated_at before update on public.clients
  for each row execute function app.set_updated_at();
create trigger client_contacts_set_updated_at before update on public.client_contacts
  for each row execute function app.set_updated_at();
create trigger client_portal_users_set_updated_at before update on public.client_portal_users
  for each row execute function app.set_updated_at();
create trigger system_settings_set_updated_at before update on public.system_settings
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Deny by default: RLS on, no access until policies are created.
-- ---------------------------------------------------------------------------
alter table public.companies           enable row level security;
alter table public.profiles            enable row level security;
alter table public.roles               enable row level security;
alter table public.permissions         enable row level security;
alter table public.role_permissions    enable row level security;
alter table public.company_members     enable row level security;
alter table public.clients             enable row level security;
alter table public.client_contacts     enable row level security;
alter table public.client_portal_users enable row level security;
alter table public.audit_logs          enable row level security;
alter table public.system_settings     enable row level security;

-- Anonymous (signed-out) callers get no table access at all.
revoke all on public.companies, public.profiles, public.roles, public.permissions,
  public.role_permissions, public.company_members, public.clients, public.client_contacts,
  public.client_portal_users, public.audit_logs, public.system_settings from anon;
