-- CargoFlow Ghana — Phase 3, migration A: finance reference data.
--   currencies, exchange rates (append-only, historical), document numbering,
--   chart of accounts, expense categories, suppliers, financial audit flag.
--
-- Security: every company-owned finance table is readable only with
-- finance.view (or invoices.view for invoice data) and writable only with
-- finance.manage / invoices.*. Those permissions can only ever be held by
-- super_admin, managing_director and accountant (Phase 1 DB guard).
-- Money: numeric(18,2) amounts, numeric(18,6) exchange rates — never floats.

-- ===========================================================================
-- 1. Currencies (global reference) and per-company exchange rates
-- ===========================================================================
create table public.currencies (
  code        char(3) primary key check (code ~ '^[A-Z]{3}$'),
  name        text not null,
  minor_units smallint not null default 2 check (minor_units between 0 and 4),
  is_active   boolean not null default true
);
comment on table public.currencies is
  'Supported currencies. Owner decision: GHS (base) and USD; more can be added as rows without schema changes.';
insert into public.currencies (code, name) values ('GHS', 'Ghana cedi'), ('USD', 'US dollar');

alter table public.currencies enable row level security;
revoke all on public.currencies from anon, authenticated;
grant select on public.currencies to authenticated;
create policy currencies_select on public.currencies for select to authenticated using (true);

create table public.exchange_rates (
  id            bigint generated always as identity primary key,
  company_id    uuid not null references public.companies (id) on delete cascade,
  from_currency char(3) not null references public.currencies (code),
  to_currency   char(3) not null references public.currencies (code),
  rate          numeric(18, 6) not null check (rate > 0),
  effective_on  date not null,
  source        text not null default 'manual' check (char_length(source) between 2 and 100),
  notes         text check (notes is null or char_length(notes) <= 300),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (from_currency <> to_currency)
);
comment on table public.exchange_rates is
  'Append-only rate history (1 unit of from_currency = rate units of to_currency). A correction is a NEW row; '
  'the latest row for a date wins. Transactions also store the rate they used, so history is never lost.';
create index exchange_rates_lookup_idx on public.exchange_rates (company_id, from_currency, to_currency, effective_on desc, created_at desc);

-- ===========================================================================
-- 2. Helpers
-- ===========================================================================
create function app.base_currency(p_company_id uuid)
returns char(3)
language sql
stable
security definer
set search_path = ''
as $$
  select base_currency from public.companies where id = p_company_id;
$$;

-- Rate to convert p_currency into the company's base currency on p_on (null if unknown).
create function app.rate_to_base(p_company_id uuid, p_currency char(3), p_on date)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base char(3) := app.base_currency(p_company_id);
  v_rate numeric;
begin
  if p_currency = v_base then
    return 1;
  end if;
  select r.rate into v_rate
  from public.exchange_rates r
  where r.company_id = p_company_id and r.from_currency = p_currency and r.to_currency = v_base and r.effective_on <= p_on
  order by r.effective_on desc, r.created_at desc, r.id desc
  limit 1;
  return v_rate;
end;
$$;

-- Validates/fills a transaction's exchange rate (raises if unknown).
create function app.resolve_rate(p_company_id uuid, p_currency char(3), p_on date, p_given numeric)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rate numeric;
begin
  if p_currency = app.base_currency(p_company_id) then
    if p_given is not null and p_given <> 1 then
      raise exception 'The exchange rate for the base currency must be 1' using errcode = 'check_violation';
    end if;
    return 1;
  end if;
  v_rate := coalesce(p_given, app.rate_to_base(p_company_id, p_currency, p_on));
  if v_rate is null or v_rate <= 0 then
    raise exception 'No % exchange rate is recorded on or before %', p_currency, p_on using errcode = 'check_violation';
  end if;
  return v_rate;
end;
$$;

-- Gap-free document numbers per company / document type / Ghana year,
-- allocated inside the caller's transaction (row lock until commit).
create table public.document_sequences (
  company_id uuid not null references public.companies (id) on delete cascade,
  doc_type   text not null check (doc_type in ('invoice', 'receipt', 'supplier_payment', 'expense', 'journal')),
  year       int not null check (year between 2000 and 2999),
  last_value int not null default 0,
  primary key (company_id, doc_type, year)
);
comment on table public.document_sequences is 'Gap-free numbering counters. Written only by app.next_document_number().';
alter table public.document_sequences enable row level security;
revoke all on public.document_sequences from anon, authenticated;

create function app.next_document_number(p_company_id uuid, p_doc_type text, p_prefix text, p_on date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year int := extract(year from coalesce(p_on, (now() at time zone 'Africa/Accra')::date))::int;
  v_next int;
begin
  insert into public.document_sequences as s (company_id, doc_type, year, last_value)
  values (p_company_id, p_doc_type, v_year, 1)
  on conflict (company_id, doc_type, year) do update set last_value = s.last_value + 1
  returning s.last_value into v_next;
  return p_prefix || '-' || v_year || '-' || lpad(v_next::text, 6, '0');
end;
$$;

-- RPC flag: set by finance RPCs so guard triggers can tell a controlled
-- state change from a direct API write.
create function app.in_finance_rpc()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('app.finance_rpc', true), '') = 'on';
$$;

-- ===========================================================================
-- 3. Chart of accounts
-- ===========================================================================
create table public.ledger_accounts (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  code         text not null check (code ~ '^[0-9]{3,6}$'),
  name         text not null check (char_length(btrim(name)) between 2 and 120),
  account_type text not null check (account_type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
  system_key   text check (system_key is null or system_key ~ '^[a-z_]+$'),
  description  text check (description is null or char_length(description) <= 300),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);
create unique index ledger_accounts_system_key_uidx on public.ledger_accounts (company_id, system_key) where system_key is not null;
comment on column public.ledger_accounts.system_key is
  'Accounts used by automatic postings (e.g. accounts_receivable, disbursements_recoverable). Fixed once set.';

create function app.system_account(p_company_id uuid, p_key text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.ledger_accounts where company_id = p_company_id and system_key = p_key and is_active;
  if v_id is null then
    raise exception 'System account % is missing or inactive', p_key using errcode = 'check_violation';
  end if;
  return v_id;
end;
$$;

create function app.ledger_accounts_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.system_key is not null and (new.system_key is distinct from old.system_key
        or new.account_type is distinct from old.account_type or not new.is_active) then
      raise exception 'System accounts keep their key and type and cannot be deactivated'
        using errcode = 'check_violation';
    end if;
    if new.account_type is distinct from old.account_type
       and exists (select 1 from public.journal_lines l where l.account_id = old.id) then
      raise exception 'The type of an account with postings cannot change' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- 4. Expense categories and suppliers
-- ===========================================================================
create table public.expense_categories (
  id                     uuid primary key default gen_random_uuid(),
  company_id             uuid not null references public.companies (id) on delete cascade,
  name                   text not null check (char_length(btrim(name)) between 2 and 120),
  ledger_account_id      uuid not null,
  is_disbursement_default boolean not null default false,
  is_active              boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (ledger_account_id, company_id) references public.ledger_accounts (id, company_id),
  unique (id, company_id)
);
create unique index expense_categories_name_uidx on public.expense_categories (company_id, lower(name));
comment on column public.expense_categories.is_disbursement_default is
  'Suggests "paid on behalf of client" (recoverable disbursement, never revenue or expense).';

create function app.expense_categories_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.ledger_accounts a
                 where a.id = new.ledger_account_id and a.account_type = 'expense') then
    raise exception 'An expense category must use an expense account' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create table public.suppliers (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id) on delete cascade,
  name               text not null check (char_length(btrim(name)) between 2 and 200),
  supplier_type      text not null default 'other' check (supplier_type in (
                       'shipping_line', 'terminal', 'haulier', 'customs', 'government', 'agent', 'utility', 'other')),
  shipping_line_id   uuid,
  tin                text check (tin is null or char_length(tin) <= 40),
  email              text check (email is null or char_length(email) <= 254),
  phone              text check (phone is null or char_length(phone) <= 40),
  address            text check (address is null or char_length(address) <= 500),
  payment_terms_days smallint check (payment_terms_days is null or payment_terms_days between 0 and 365),
  notes              text check (notes is null or char_length(notes) <= 1000),
  is_active          boolean not null default true,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Reuses the Phase 2 shipping line reference data.
  foreign key (shipping_line_id, company_id) references public.shipping_lines (id, company_id),
  unique (id, company_id)
);
create unique index suppliers_name_uidx on public.suppliers (company_id, lower(name));

-- ===========================================================================
-- 5. Default chart of accounts and categories (Ghana freight forwarder)
-- ===========================================================================
create function app.seed_finance_defaults(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ledger_accounts (company_id, code, name, account_type, system_key) values
    (p_company_id, '1000', 'Cash on hand', 'asset', 'cash'),
    (p_company_id, '1010', 'Bank — GHS', 'asset', 'bank_ghs'),
    (p_company_id, '1020', 'Bank — USD', 'asset', 'bank_usd'),
    (p_company_id, '1030', 'Mobile money', 'asset', 'mobile_money'),
    (p_company_id, '1100', 'Accounts receivable — clients', 'asset', 'accounts_receivable'),
    (p_company_id, '1150', 'Recoverable client disbursements', 'asset', 'disbursements_recoverable'),
    (p_company_id, '1200', 'Input VAT recoverable', 'asset', 'tax_input'),
    (p_company_id, '2000', 'Accounts payable — suppliers', 'liability', 'accounts_payable'),
    (p_company_id, '2100', 'Client advances and deposits', 'liability', 'client_advances'),
    (p_company_id, '2200', 'VAT and levies payable', 'liability', 'tax_output'),
    (p_company_id, '3000', 'Owner''s capital', 'equity', 'capital'),
    (p_company_id, '3100', 'Retained earnings', 'equity', 'retained_earnings'),
    (p_company_id, '4000', 'Forwarding and agency fees', 'revenue', 'revenue_forwarding'),
    (p_company_id, '4010', 'Customs clearing fees', 'revenue', null),
    (p_company_id, '4020', 'Handling and documentation fees', 'revenue', null),
    (p_company_id, '4030', 'Haulage income', 'revenue', null),
    (p_company_id, '4900', 'Foreign exchange gains', 'revenue', 'fx_gain'),
    (p_company_id, '5000', 'Direct shipment costs', 'expense', 'direct_costs'),
    (p_company_id, '5010', 'Haulage and trucking costs', 'expense', null),
    (p_company_id, '5020', 'Port and terminal charges (company-borne)', 'expense', null),
    (p_company_id, '6000', 'Salaries and wages', 'expense', null),
    (p_company_id, '6010', 'Rent and utilities', 'expense', null),
    (p_company_id, '6020', 'Fuel and transport', 'expense', null),
    (p_company_id, '6030', 'Communication and internet', 'expense', null),
    (p_company_id, '6040', 'Office supplies', 'expense', null),
    (p_company_id, '6050', 'Bank charges', 'expense', 'bank_charges'),
    (p_company_id, '6900', 'Foreign exchange losses', 'expense', 'fx_loss')
  on conflict do nothing;

  insert into public.expense_categories (company_id, name, ledger_account_id, is_disbursement_default)
  select p_company_id, v.name, a.id, v.disb
  from (values
    ('Customs duties and levies', '5000', true),
    ('Port and terminal charges', '5020', false),
    ('Shipping line charges', '5000', false),
    ('Haulage and trucking', '5010', false),
    ('Documentation and permits', '5000', false),
    ('Salaries and wages', '6000', false),
    ('Rent and utilities', '6010', false),
    ('Fuel and transport', '6020', false),
    ('Communication and internet', '6030', false),
    ('Office supplies', '6040', false),
    ('Bank charges', '6050', false)
  ) as v(name, code, disb)
  join public.ledger_accounts a on a.company_id = p_company_id and a.code = v.code
  on conflict do nothing;
end;
$$;

-- Company defaults now include finance (keeps Phase 1 settings and Phase 2 milestones).
create or replace function app.seed_company_defaults()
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
  perform app.seed_milestone_templates(new.id);
  perform app.seed_finance_defaults(new.id);
  return new;
end;
$$;

-- ===========================================================================
-- 6. Financial audit: flag finance rows in the existing append-only audit log
-- ===========================================================================
-- Reuses public.audit_logs (Phase 1). Rows about financial entities are
-- visible only to finance.view holders, even if a non-finance role is ever
-- given audit.view.
alter table public.audit_logs
  add column is_financial boolean generated always as (coalesce(entity_type in (
    'client_credit_terms', 'exchange_rates', 'ledger_accounts', 'expense_categories', 'suppliers',
    'invoices', 'invoice_items', 'client_payments', 'payment_allocations', 'supplier_payments',
    'expenses', 'journal_entries', 'journal_lines'), false)) stored;
create index audit_logs_financial_idx on public.audit_logs (company_id, created_at desc) where is_financial;

drop policy audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    company_id is not null
    and case when is_financial then app.has_permission(company_id, 'finance.view')
             else app.has_permission(company_id, 'audit.view') end
  );

-- ===========================================================================
-- 7. Triggers, privileges, RLS
-- ===========================================================================
create function app.block_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Rows go only when their company is deleted (cascade).
  if tg_op = 'DELETE' and not exists (select 1 from public.companies where id = old.company_id) then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end;
$$;

create trigger exchange_rates_append_only before update or delete on public.exchange_rates
  for each row execute function app.block_mutation();
create trigger ledger_accounts_guard before update on public.ledger_accounts
  for each row execute function app.ledger_accounts_guard();
create trigger expense_categories_guard before insert or update on public.expense_categories
  for each row execute function app.expense_categories_guard();

create function app.stamp_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  elsif new.created_by is distinct from old.created_by then
    raise exception 'created_by cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end;
$$;

create trigger exchange_rates_stamp before insert on public.exchange_rates
  for each row execute function app.stamp_created_by();
create trigger suppliers_stamp before insert or update on public.suppliers
  for each row execute function app.stamp_created_by();

create trigger ledger_accounts_set_updated_at before update on public.ledger_accounts for each row execute function app.set_updated_at();
create trigger expense_categories_set_updated_at before update on public.expense_categories for each row execute function app.set_updated_at();
create trigger suppliers_set_updated_at before update on public.suppliers for each row execute function app.set_updated_at();
create trigger ledger_accounts_lock_company before update on public.ledger_accounts for each row execute function app.prevent_company_change();
create trigger expense_categories_lock_company before update on public.expense_categories for each row execute function app.prevent_company_change();
create trigger suppliers_lock_company before update on public.suppliers for each row execute function app.prevent_company_change();
create trigger exchange_rates_audit after insert on public.exchange_rates for each row execute function app.audit_row_change();
create trigger ledger_accounts_audit after insert or update or delete on public.ledger_accounts for each row execute function app.audit_row_change();
create trigger expense_categories_audit after insert or update or delete on public.expense_categories for each row execute function app.audit_row_change();
create trigger suppliers_audit after insert or update or delete on public.suppliers for each row execute function app.audit_row_change();

revoke all on function app.base_currency(uuid), app.rate_to_base(uuid, char, date), app.resolve_rate(uuid, char, date, numeric),
  app.next_document_number(uuid, text, text, date), app.in_finance_rpc(), app.system_account(uuid, text),
  app.ledger_accounts_guard(), app.expense_categories_guard(), app.seed_finance_defaults(uuid),
  app.block_mutation(), app.stamp_created_by()
from public, anon;
revoke all on function app.next_document_number(uuid, text, text, date), app.seed_finance_defaults(uuid) from authenticated;
grant execute on function app.base_currency(uuid), app.rate_to_base(uuid, char, date), app.resolve_rate(uuid, char, date, numeric),
  app.in_finance_rpc(), app.system_account(uuid, text) to authenticated, service_role;

alter table public.exchange_rates     enable row level security;
alter table public.ledger_accounts    enable row level security;
alter table public.expense_categories enable row level security;
alter table public.suppliers          enable row level security;
revoke all on public.exchange_rates, public.ledger_accounts, public.expense_categories, public.suppliers from anon, authenticated;

grant select on public.exchange_rates to authenticated;
grant insert (company_id, from_currency, to_currency, rate, effective_on, source, notes) on public.exchange_rates to authenticated;
create policy exchange_rates_select on public.exchange_rates for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy exchange_rates_insert on public.exchange_rates for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.ledger_accounts to authenticated;
grant insert (company_id, code, name, account_type, description, is_active) on public.ledger_accounts to authenticated;
grant update (name, description, is_active) on public.ledger_accounts to authenticated;
create policy ledger_accounts_select on public.ledger_accounts for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy ledger_accounts_insert on public.ledger_accounts for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
create policy ledger_accounts_update on public.ledger_accounts for update to authenticated
  using (app.has_permission(company_id, 'finance.manage')) with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.expense_categories to authenticated;
grant insert (company_id, name, ledger_account_id, is_disbursement_default, is_active) on public.expense_categories to authenticated;
grant update (name, ledger_account_id, is_disbursement_default, is_active) on public.expense_categories to authenticated;
create policy expense_categories_select on public.expense_categories for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy expense_categories_insert on public.expense_categories for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
create policy expense_categories_update on public.expense_categories for update to authenticated
  using (app.has_permission(company_id, 'finance.manage')) with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.suppliers to authenticated;
grant insert (company_id, name, supplier_type, shipping_line_id, tin, email, phone, address, payment_terms_days, notes, is_active)
  on public.suppliers to authenticated;
grant update (name, supplier_type, shipping_line_id, tin, email, phone, address, payment_terms_days, notes, is_active)
  on public.suppliers to authenticated;
create policy suppliers_select on public.suppliers for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy suppliers_insert on public.suppliers for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
create policy suppliers_update on public.suppliers for update to authenticated
  using (app.has_permission(company_id, 'finance.manage')) with check (app.has_permission(company_id, 'finance.manage'));

-- Backfill companies created before this migration.
select app.seed_finance_defaults(id) from public.companies;
