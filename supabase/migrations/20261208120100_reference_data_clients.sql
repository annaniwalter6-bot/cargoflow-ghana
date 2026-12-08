-- CargoFlow Ghana — Phase 2, migration B: shared helpers, shipping lines,
-- client kind and (financial) client credit terms.
--
-- Requirements: docs/phase-2-requirements.md. Design: docs/phase-2-plan.md.

-- ===========================================================================
-- 1. Shared helpers
-- ===========================================================================

-- Can the caller manage shipments of this direction in this company?
-- (shipments.manage_import / shipments.manage_export — owner decision: import
-- officers manage imports only, export officers exports only.)
create function app.can_manage_shipments(p_company_id uuid, p_direction text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_direction in ('import', 'export')
     and app.has_permission(p_company_id, 'shipments.manage_' || p_direction);
$$;

-- Can the caller manage shipments of either direction (shared reference data
-- such as shipping lines and the container master)?
create function app.can_manage_any_shipments(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.has_permission(p_company_id, 'shipments.manage_import')
      or app.has_permission(p_company_id, 'shipments.manage_export');
$$;

-- Is the user an active staff member of the company? (assignees, responsible staff)
create function app.is_active_member(p_company_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members m
    join public.profiles p on p.id = m.user_id
    where m.company_id = p_company_id and m.user_id = p_user_id and m.status = 'active' and p.is_active
  );
$$;

-- Today in Ghana (deadlines are calendar days in Africa/Accra).
create function app.today_gh()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Africa/Accra')::date;
$$;

-- ISO 6346 container number: owner code + U/J/Z + 6-digit serial + check digit.
create function app.is_valid_container_number(p_number text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  v_values constant int[] := array[10,12,13,14,15,16,17,18,19,20,21,23,24,25,26,27,28,29,30,31,32,34,35,36,37,38];
  v_sum int := 0;
  v_char text;
begin
  if p_number is null or p_number !~ '^[A-Z]{3}[UJZ][0-9]{7}$' then
    return false;
  end if;
  for i in 1..10 loop
    v_char := substr(p_number, i, 1);
    v_sum := v_sum + (case when i <= 4 then v_values[strpos(v_letters, v_char)] else v_char::int end) * (1 << (i - 1));
  end loop;
  return (v_sum % 11) % 10 = substr(p_number, 11, 1)::int;
end;
$$;

-- IMO ship identification number: 7 digits, last is a check digit
-- (sum of the first six digits weighted 7..2, modulo 10).
create function app.is_valid_imo_number(p_imo text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_sum int := 0;
begin
  if p_imo is null or p_imo !~ '^[0-9]{7}$' then
    return false;
  end if;
  for i in 1..6 loop
    v_sum := v_sum + substr(p_imo, i, 1)::int * (8 - i);
  end loop;
  return v_sum % 10 = substr(p_imo, 7, 1)::int;
end;
$$;

-- Lenient uuid cast (storage paths, user input): null instead of an error.
create function app.try_uuid(p_text text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;

revoke all on function
  app.can_manage_shipments(uuid, text), app.can_manage_any_shipments(uuid), app.is_active_member(uuid, uuid),
  app.today_gh(), app.is_valid_container_number(text), app.is_valid_imo_number(text), app.try_uuid(text)
from public, anon;
grant execute on function
  app.can_manage_shipments(uuid, text), app.can_manage_any_shipments(uuid), app.is_active_member(uuid, uuid),
  app.today_gh(), app.is_valid_container_number(text), app.is_valid_imo_number(text), app.try_uuid(text)
to authenticated, service_role;

-- ===========================================================================
-- 2. Shipping lines (company reference data)
-- ===========================================================================
create table public.shipping_lines (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 2 and 120),
  scac_code  text check (scac_code is null or scac_code ~ '^[A-Z]{2,4}$'),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create unique index shipping_lines_company_name_uidx on public.shipping_lines (company_id, lower(name));

create trigger shipping_lines_set_updated_at before update on public.shipping_lines
  for each row execute function app.set_updated_at();
create trigger shipping_lines_lock_company before update on public.shipping_lines
  for each row execute function app.prevent_company_change();
create trigger shipping_lines_audit after insert or update or delete on public.shipping_lines
  for each row execute function app.audit_row_change();

alter table public.shipping_lines enable row level security;
revoke all on public.shipping_lines from anon, authenticated;
grant select on public.shipping_lines to authenticated;
grant insert (company_id, name, scac_code, is_active) on public.shipping_lines to authenticated;
grant update (name, scac_code, is_active) on public.shipping_lines to authenticated;

create policy shipping_lines_select on public.shipping_lines
  for select to authenticated
  using (app.has_permission(company_id, 'shipments.view') or app.has_permission(company_id, 'vessels.view'));
create policy shipping_lines_insert on public.shipping_lines
  for insert to authenticated
  with check (app.can_manage_any_shipments(company_id) or app.has_permission(company_id, 'vessels.manage'));
create policy shipping_lines_update on public.shipping_lines
  for update to authenticated
  using (app.can_manage_any_shipments(company_id) or app.has_permission(company_id, 'vessels.manage'))
  with check (app.can_manage_any_shipments(company_id) or app.has_permission(company_id, 'vessels.manage'));
-- No delete: deactivate instead (shipments and containers keep their history).

-- ===========================================================================
-- 3. Clients: company or individual
-- ===========================================================================
alter table public.clients
  add column client_kind text not null default 'company' check (client_kind in ('company', 'individual'));
comment on column public.clients.client_kind is 'Company (organisation) or individual client. Both can have contacts.';

-- ===========================================================================
-- 4. Client credit terms — FINANCIAL information
-- ===========================================================================
-- Kept out of `clients` so operational staff (who can read clients) never
-- receive it: readable only with finance.view, writable with finance.manage
-- (Super Administrator, Managing Director, Accountant).
create table public.client_credit_terms (
  client_id          uuid primary key,
  company_id         uuid not null,
  payment_terms_days smallint not null check (payment_terms_days between 0 and 365),
  credit_limit       numeric(18, 2) check (credit_limit is null or credit_limit >= 0),
  currency           char(3) not null default 'GHS' check (currency in ('GHS', 'USD')),
  notes              text check (notes is null or char_length(notes) <= 500),
  updated_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id) on delete cascade
);
comment on table public.client_credit_terms is 'Financial. Visible to finance.view holders only.';

create function app.stamp_updated_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.updated_by := (select auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function app.stamp_updated_by() from public, anon;

create trigger client_credit_terms_stamp before insert or update on public.client_credit_terms
  for each row execute function app.stamp_updated_by();
create trigger client_credit_terms_set_updated_at before update on public.client_credit_terms
  for each row execute function app.set_updated_at();
create trigger client_credit_terms_lock_company before update on public.client_credit_terms
  for each row execute function app.prevent_company_change();
create trigger client_credit_terms_audit after insert or update or delete on public.client_credit_terms
  for each row execute function app.audit_row_change();

alter table public.client_credit_terms enable row level security;
revoke all on public.client_credit_terms from anon, authenticated;
grant select, delete on public.client_credit_terms to authenticated;
grant insert (client_id, company_id, payment_terms_days, credit_limit, currency, notes) on public.client_credit_terms to authenticated;
grant update (payment_terms_days, credit_limit, currency, notes) on public.client_credit_terms to authenticated;

create policy client_credit_terms_select on public.client_credit_terms
  for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy client_credit_terms_insert on public.client_credit_terms
  for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
create policy client_credit_terms_update on public.client_credit_terms
  for update to authenticated
  using (app.has_permission(company_id, 'finance.manage'))
  with check (app.has_permission(company_id, 'finance.manage'));
create policy client_credit_terms_delete on public.client_credit_terms
  for delete to authenticated using (app.has_permission(company_id, 'finance.manage'));
