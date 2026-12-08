-- CargoFlow Ghana — Phase 3.1: split invoice tax into VAT, NHIL and GETFund.
--
-- Owner decision (2026-12-08): invoices show VAT, NHIL and GETFund separately.
-- Ghana VAT Act, 2025 (Act 1151), effective 1 January 2026: VAT 15%, NHIL 2.5%
-- and GETFund Levy 2.5%, all charged on the same base (the taxable value); the
-- COVID-19 levy is abolished. Rates are DATA (append-only, effective-dated per
-- company), not code, so a future change is a new rate row.
--
--   * tax_codes            STD (standard rated), ZERO (zero rated), EXEMPT — per company
--   * tax_rates            component rates per code with effective dates (append-only)
--   * invoice_items        tax_code_id replaces the single tax_rate; tax_amount is
--                          computed by the database from the component rates
--   * invoice_item_taxes   per-line breakdown snapshot (component, rate, amount)
--   * ledger               VAT, NHIL and GETFund post to separate payable accounts
--   * issue_invoice        refuses to issue if rates changed since the lines were saved
--
-- No invoice data exists in any environment yet, so invoice_items columns are
-- replaced in place.

-- ---------------------------------------------------------------------------
-- 1. Ledger accounts for the separate levies
-- ---------------------------------------------------------------------------
create or replace function app.seed_finance_defaults(p_company_id uuid)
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
    (p_company_id, '2200', 'Output VAT payable', 'liability', 'tax_output'),
    (p_company_id, '2210', 'NHIL payable', 'liability', 'tax_nhil'),
    (p_company_id, '2220', 'GETFund levy payable', 'liability', 'tax_getfund'),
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

-- Existing companies: add the two levy accounts and rename 2200 if untouched.
select app.seed_finance_defaults(id) from public.companies;
update public.ledger_accounts set name = 'Output VAT payable'
 where system_key = 'tax_output' and name = 'VAT and levies payable';

-- ---------------------------------------------------------------------------
-- 2. Tax codes and effective-dated component rates
-- ---------------------------------------------------------------------------
create table public.tax_codes (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  code        text not null check (code ~ '^[A-Z][A-Z0-9_]{1,19}$'),
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  description text check (description is null or char_length(description) <= 300),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);
comment on table public.tax_codes is 'Output tax treatment for invoice lines (e.g. STD, ZERO, EXEMPT). Deactivate, never delete.';

create table public.tax_rates (
  id             bigint generated always as identity primary key,
  company_id     uuid not null references public.companies (id) on delete cascade,
  tax_code_id    uuid not null,
  component      text not null check (component in ('vat', 'nhil', 'getfund')),
  rate           numeric(6, 3) not null check (rate between 0 and 100),
  effective_from date not null,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (tax_code_id, company_id) references public.tax_codes (id, company_id),
  unique (tax_code_id, component, effective_from)
);
comment on table public.tax_rates is
  'Append-only component rates per tax code. The latest effective_from on or before a date applies; a rate change is a new row.';

-- Rates of a tax code on a date (one row per component; a 0% row still counts).
create function app.tax_components(p_tax_code_id uuid, p_on date)
returns table (component text, rate numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (r.component) r.component, r.rate
  from public.tax_rates r
  where r.tax_code_id = p_tax_code_id and r.effective_from <= p_on
  order by r.component, r.effective_from desc, r.id desc;
$$;

create function app.seed_tax_defaults(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.tax_codes (company_id, code, name, description) values
    (p_company_id, 'STD', 'Standard rated', 'VAT 15% + NHIL 2.5% + GETFund 2.5% on the same base (VAT Act 2025, Act 1151)'),
    (p_company_id, 'ZERO', 'Zero rated', 'Taxable at 0% (e.g. qualifying exports and international transport — confirm with GRA)'),
    (p_company_id, 'EXEMPT', 'Exempt', 'Outside the scope of VAT and levies')
  on conflict (company_id, code) do nothing;

  insert into public.tax_rates (company_id, tax_code_id, component, rate, effective_from)
  select p_company_id, c.id, v.component, v.rate, date '2026-01-01'
  from (values ('STD', 'vat', 15.000), ('STD', 'nhil', 2.500), ('STD', 'getfund', 2.500), ('ZERO', 'vat', 0.000))
       as v(code, component, rate)
  join public.tax_codes c on c.company_id = p_company_id and c.code = v.code
  on conflict (tax_code_id, component, effective_from) do nothing;
end;
$$;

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
  perform app.seed_tax_defaults(new.id);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Invoice lines: tax code + computed component breakdown
-- ---------------------------------------------------------------------------
alter table public.invoice_items drop constraint invoice_items_check;
alter table public.invoice_items drop column tax_amount;
alter table public.invoice_items drop column tax_rate;
alter table public.invoice_items
  add column tax_code_id uuid,
  add column tax_amount  numeric(18, 2) not null default 0 check (tax_amount >= 0),
  add column tax_date    date,
  add constraint invoice_items_tax_code_fk foreign key (tax_code_id, company_id) references public.tax_codes (id, company_id),
  add constraint invoice_items_disbursement_untaxed check (item_type = 'service' or tax_code_id is null),
  add constraint invoice_items_id_company_key unique (id, company_id);
comment on column public.invoice_items.tax_code_id is 'Null = no tax. Disbursements carry no tax.';
comment on column public.invoice_items.tax_amount is 'Sum of the component amounts in invoice_item_taxes (computed by the database).';
comment on column public.invoice_items.tax_date is 'Date whose rates were applied when the line was saved.';

create table public.invoice_item_taxes (
  id         bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  item_id    uuid not null,
  component  text not null check (component in ('vat', 'nhil', 'getfund')),
  rate       numeric(6, 3) not null,
  amount     numeric(18, 2) not null check (amount >= 0),
  foreign key (item_id, company_id) references public.invoice_items (id, company_id) on delete cascade,
  unique (item_id, component)
);
comment on table public.invoice_item_taxes is 'Per-line VAT/NHIL/GETFund snapshot. Written by the database only.';

-- BEFORE: compute the line tax from the component rates in force today.
create function app.invoice_items_tax()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base numeric := round(new.quantity * new.unit_price, 2);
begin
  if new.tax_code_id is null then
    new.tax_amount := 0;
    new.tax_date := null;
    return new;
  end if;
  if (tg_op = 'INSERT' or new.tax_code_id is distinct from old.tax_code_id)
     and not exists (select 1 from public.tax_codes c where c.id = new.tax_code_id and c.is_active) then
    raise exception 'Choose an active tax code' using errcode = 'check_violation';
  end if;
  new.tax_date := app.today_gh();
  select coalesce(sum(round(v_base * t.rate / 100, 2)), 0) into new.tax_amount
  from app.tax_components(new.tax_code_id, new.tax_date) t;
  return new;
end;
$$;

-- AFTER: replace the breakdown snapshot.
create function app.invoice_items_tax_breakdown()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.invoice_item_taxes where item_id = new.id;
  if new.tax_code_id is not null then
    insert into public.invoice_item_taxes (company_id, item_id, component, rate, amount)
    select new.company_id, new.id, t.component, t.rate, round(round(new.quantity * new.unit_price, 2) * t.rate / 100, 2)
    from app.tax_components(new.tax_code_id, new.tax_date) t;
  end if;
  return null;
end;
$$;

create trigger invoice_items_tax before insert or update on public.invoice_items
  for each row execute function app.invoice_items_tax();
create trigger invoice_items_tax_breakdown after insert or update on public.invoice_items
  for each row execute function app.invoice_items_tax_breakdown();

-- ---------------------------------------------------------------------------
-- 4. Issue: post each component to its own account; refuse stale rates
-- ---------------------------------------------------------------------------
create or replace function public.issue_invoice(p_invoice_id uuid, p_issue_date date default null, p_exchange_rate numeric default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.invoices := app.lock_invoice(p_invoice_id, 'invoices.approve');
  v_date date := coalesce(p_issue_date, (now() at time zone 'Africa/Accra')::date);
  v_rate numeric;
  v_number text;
  v_terms int;
  v_lines jsonb;
  v_entry uuid;
begin
  if v.status <> 'approved' then
    raise exception 'Only approved invoices can be issued' using errcode = 'check_violation';
  end if;
  if v.drafted_by = (select auth.uid()) then
    raise exception 'You cannot issue an invoice you drafted' using errcode = 'insufficient_privilege';
  end if;
  -- The rates saved on each line must still be the rates in force on the issue date.
  if exists (
    select 1 from public.invoice_items i
    where i.invoice_id = p_invoice_id and i.tax_code_id is not null
      and (select array_agg(t.component || ':' || t.rate order by t.component) from public.invoice_item_taxes t where t.item_id = i.id)
          is distinct from
          (select array_agg(c.component || ':' || c.rate order by c.component) from app.tax_components(i.tax_code_id, v_date) c)
  ) then
    raise exception 'Tax rates on % differ from the rates saved on the invoice lines; send it back so the lines can be re-saved', v_date
      using errcode = 'check_violation';
  end if;
  v_rate := app.resolve_rate(v.company_id, v.currency, v_date, p_exchange_rate);
  v_number := app.next_document_number(v.company_id, 'invoice', 'INV', v_date);
  select payment_terms_days into v_terms from public.client_credit_terms where client_id = v.client_id;

  -- Credit each line's account (grouped) and each tax component's payable account;
  -- debit receivables with the exact sum.
  with credits as (
    select it.account_id, sum(app.to_base(it.amount, v_rate)) as base
    from public.invoice_items it where it.invoice_id = p_invoice_id group by it.account_id
    union all
    select app.system_account(v.company_id, case t.component when 'vat' then 'tax_output'
                                                             when 'nhil' then 'tax_nhil' else 'tax_getfund' end),
           sum(app.to_base(t.amount, v_rate))
    from public.invoice_item_taxes t join public.invoice_items it on it.id = t.item_id
    where it.invoice_id = p_invoice_id
    group by t.component
    having sum(t.amount) > 0
  )
  select jsonb_agg(x) into v_lines from (
    select jsonb_build_object('account_id', app.system_account(v.company_id, 'accounts_receivable'),
             'debit', (select sum(base) from credits), 'client_id', v.client_id, 'shipment_id', v.shipment_id,
             'description', 'Invoice ' || v_number) as x
    union all
    select jsonb_build_object('account_id', c.account_id, 'credit', c.base, 'client_id', v.client_id,
             'shipment_id', v.shipment_id, 'description', 'Invoice ' || v_number)
    from credits c
  ) q;

  v_entry := app.post_system_entry(v.company_id, v_date, 'Invoice ' || v_number, 'invoice', p_invoice_id, v.currency, v_rate, v_lines);

  perform set_config('app.finance_rpc', 'on', true);
  update public.invoices set
    status = 'issued', invoice_number = v_number, issue_date = v_date, exchange_rate = v_rate,
    due_date = coalesce(due_date, v_date + coalesce(v_terms, 0)),
    issued_by = (select auth.uid()), issued_at = now(), journal_entry_id = v_entry
  where id = p_invoice_id;
  perform set_config('app.finance_rpc', '', true);
  return v_number;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Financial audit coverage for the new tables
-- ---------------------------------------------------------------------------
drop policy audit_logs_select on public.audit_logs;
drop index public.audit_logs_financial_idx;
alter table public.audit_logs drop column is_financial;
alter table public.audit_logs
  add column is_financial boolean generated always as (coalesce(entity_type in (
    'client_credit_terms', 'exchange_rates', 'ledger_accounts', 'expense_categories', 'suppliers',
    'invoices', 'invoice_items', 'client_payments', 'payment_allocations', 'supplier_payments',
    'expenses', 'journal_entries', 'journal_lines', 'tax_codes', 'tax_rates'), false)) stored;
create index audit_logs_financial_idx on public.audit_logs (company_id, created_at desc) where is_financial;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    company_id is not null
    and case when is_financial then app.has_permission(company_id, 'finance.view')
             else app.has_permission(company_id, 'audit.view') end
  );

-- ---------------------------------------------------------------------------
-- 6. Triggers, privileges, RLS, seed
-- ---------------------------------------------------------------------------
create trigger tax_rates_append_only before update or delete on public.tax_rates
  for each row execute function app.block_mutation();
create trigger tax_rates_stamp before insert on public.tax_rates
  for each row execute function app.stamp_created_by();
create trigger tax_codes_set_updated_at before update on public.tax_codes for each row execute function app.set_updated_at();
create trigger tax_codes_lock_company before update on public.tax_codes for each row execute function app.prevent_company_change();
create trigger tax_codes_audit after insert or update or delete on public.tax_codes for each row execute function app.audit_row_change();
create trigger tax_rates_audit after insert on public.tax_rates for each row execute function app.audit_row_change();

revoke all on function app.tax_components(uuid, date), app.seed_tax_defaults(uuid), app.invoice_items_tax(),
  app.invoice_items_tax_breakdown() from public, anon, authenticated;
grant execute on function app.tax_components(uuid, date) to authenticated, service_role;

alter table public.tax_codes          enable row level security;
alter table public.tax_rates          enable row level security;
alter table public.invoice_item_taxes enable row level security;
revoke all on public.tax_codes, public.tax_rates, public.invoice_item_taxes from anon, authenticated;

grant select on public.tax_codes to authenticated;
grant insert (company_id, code, name, description, is_active) on public.tax_codes to authenticated;
grant update (name, description, is_active) on public.tax_codes to authenticated;
create policy tax_codes_select on public.tax_codes for select to authenticated
  using (app.has_permission(company_id, 'finance.view') or app.has_permission(company_id, 'invoices.view'));
create policy tax_codes_insert on public.tax_codes for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
create policy tax_codes_update on public.tax_codes for update to authenticated
  using (app.has_permission(company_id, 'finance.manage')) with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.tax_rates to authenticated;
grant insert (company_id, tax_code_id, component, rate, effective_from) on public.tax_rates to authenticated;
create policy tax_rates_select on public.tax_rates for select to authenticated
  using (app.has_permission(company_id, 'finance.view') or app.has_permission(company_id, 'invoices.view'));
create policy tax_rates_insert on public.tax_rates for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.invoice_item_taxes to authenticated;
create policy invoice_item_taxes_select on public.invoice_item_taxes for select to authenticated
  using (app.has_permission(company_id, 'invoices.view') or app.has_permission(company_id, 'finance.view'));

grant insert (tax_code_id), update (tax_code_id) on public.invoice_items to authenticated;

select app.seed_tax_defaults(id) from public.companies;
