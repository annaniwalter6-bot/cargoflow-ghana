-- CargoFlow Ghana — Phase 3, migration C: invoices, client payments and
-- allocations, operational expenses and supplier payments.
--
-- Accounting rules enforced here:
--   * Service lines credit REVENUE accounts; disbursement lines credit the
--     "recoverable client disbursements" asset — disbursements are never revenue.
--   * Expenses paid on behalf of a client (is_disbursement) debit that same
--     recoverable asset, never an expense account.
--   * Invoices: draft → pending_approval → approved → issued → partially_paid
--     → paid, or voided (with reversal). Only invoices.approve holders approve
--     or issue, and never an invoice they drafted. Issued invoices are immutable.
--   * Every money document posts a balanced journal entry in the same
--     transaction; corrections are reversals, never edits or deletions.
--   * Partial payments and one payment across several invoices are supported
--     through payment_allocations (same client, same currency).

-- ===========================================================================
-- 1. Invoices
-- ===========================================================================
create table public.invoices (
  id                     uuid primary key default gen_random_uuid(),
  company_id             uuid not null references public.companies (id) on delete cascade,
  client_id              uuid not null,
  shipment_id            uuid,
  invoice_number         text,
  status                 text not null default 'draft' check (status in (
                           'draft', 'pending_approval', 'approved', 'issued', 'partially_paid', 'paid', 'voided')),
  currency               char(3) not null default 'GHS' references public.currencies (code),
  exchange_rate          numeric(18, 6) check (exchange_rate is null or exchange_rate > 0),
  issue_date             date,
  due_date               date,
  subtotal_services      numeric(18, 2) not null default 0,
  subtotal_disbursements numeric(18, 2) not null default 0,
  tax_total              numeric(18, 2) not null default 0,
  total                  numeric(18, 2) not null default 0,
  amount_paid            numeric(18, 2) not null default 0 check (amount_paid >= 0),
  balance_due            numeric(18, 2) generated always as (total - amount_paid) stored,
  notes                  text check (notes is null or char_length(notes) <= 2000),
  drafted_by             uuid references public.profiles (id) on delete set null,
  submitted_at           timestamptz,
  approved_by            uuid references public.profiles (id) on delete set null,
  approved_at            timestamptz,
  rejection_reason       text,
  issued_by              uuid references public.profiles (id) on delete set null,
  issued_at              timestamptz,
  journal_entry_id       uuid,
  voided_by              uuid references public.profiles (id) on delete set null,
  voided_at              timestamptz,
  void_reason            text,
  void_journal_entry_id  uuid,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id),
  foreign key (journal_entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (void_journal_entry_id, company_id) references public.journal_entries (id, company_id),
  unique (company_id, invoice_number),
  unique (id, company_id),
  check (amount_paid <= total),
  check (status in ('draft', 'pending_approval', 'approved') or (invoice_number is not null and issue_date is not null and exchange_rate is not null)),
  check (due_date is null or issue_date is null or due_date >= issue_date)
);
comment on column public.invoices.subtotal_disbursements is 'Recoverable amounts paid on the client''s behalf. Never revenue.';
create index invoices_company_status_idx on public.invoices (company_id, status);
create index invoices_client_idx on public.invoices (client_id);
create index invoices_shipment_idx on public.invoices (shipment_id) where shipment_id is not null;

create table public.invoice_items (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  invoice_id  uuid not null,
  item_type   text not null check (item_type in ('service', 'disbursement')),
  description text not null check (char_length(btrim(description)) between 2 and 300),
  quantity    numeric(12, 3) not null default 1 check (quantity > 0),
  unit_price  numeric(18, 2) not null check (unit_price >= 0),
  amount      numeric(18, 2) generated always as (round(quantity * unit_price, 2)) stored,
  tax_rate    numeric(6, 3) not null default 0 check (tax_rate between 0 and 100),
  tax_amount  numeric(18, 2) generated always as (round(round(quantity * unit_price, 2) * tax_rate / 100, 2)) stored,
  account_id  uuid not null,
  sort_order  int not null default 100,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (invoice_id, company_id) references public.invoices (id, company_id) on delete cascade,
  foreign key (account_id, company_id) references public.ledger_accounts (id, company_id),
  check (item_type = 'service' or tax_rate = 0)
);
comment on column public.invoice_items.tax_rate is 'Percent, snapshotted per line (e.g. 15.000). Disbursements carry no tax.';
create index invoice_items_invoice_idx on public.invoice_items (invoice_id, sort_order);

-- ===========================================================================
-- 2. Client payments and allocations
-- ===========================================================================
create table public.client_payments (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references public.companies (id) on delete cascade,
  client_id             uuid not null,
  receipt_number        text not null default '',
  received_on           date not null,
  amount                numeric(18, 2) not null check (amount > 0),
  currency              char(3) not null default 'GHS' references public.currencies (code),
  exchange_rate         numeric(18, 6) check (exchange_rate is null or exchange_rate > 0),
  method                text not null check (method in ('cash', 'bank_transfer', 'mobile_money', 'cheque', 'card')),
  reference             text check (reference is null or char_length(reference) <= 100),
  deposit_account_id    uuid not null,
  notes                 text check (notes is null or char_length(notes) <= 1000),
  status                text not null default 'recorded' check (status in ('recorded', 'reversed')),
  journal_entry_id      uuid,
  reversed_at           timestamptz,
  reversed_by           uuid references public.profiles (id) on delete set null,
  reversal_reason       text,
  reversal_entry_id     uuid,
  created_by            uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id),
  foreign key (deposit_account_id, company_id) references public.ledger_accounts (id, company_id),
  foreign key (journal_entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (reversal_entry_id, company_id) references public.journal_entries (id, company_id),
  unique (company_id, receipt_number),
  unique (id, company_id)
);
create index client_payments_client_idx on public.client_payments (client_id);

create table public.payment_allocations (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  payment_id  uuid not null,
  invoice_id  uuid not null,
  amount      numeric(18, 2) not null check (amount > 0),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  reversed_at timestamptz,
  fx_journal_entry_id uuid,
  foreign key (payment_id, company_id) references public.client_payments (id, company_id) on delete cascade,
  foreign key (invoice_id, company_id) references public.invoices (id, company_id) on delete cascade,
  foreign key (fx_journal_entry_id, company_id) references public.journal_entries (id, company_id)
);
comment on column public.payment_allocations.fx_journal_entry_id is
  'Realised exchange gain/loss when a foreign-currency invoice is settled at a different rate than it was issued at.';
create index payment_allocations_payment_idx on public.payment_allocations (payment_id);
create index payment_allocations_invoice_idx on public.payment_allocations (invoice_id);

-- ===========================================================================
-- 3. Expenses and supplier payments
-- ===========================================================================
create table public.expenses (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  expense_number       text not null default '',
  category_id          uuid not null,
  supplier_id          uuid,
  shipment_id          uuid,
  client_id            uuid,
  is_disbursement      boolean not null default false,
  description          text not null check (char_length(btrim(description)) between 2 and 300),
  amount               numeric(18, 2) not null check (amount > 0),
  currency             char(3) not null default 'GHS' references public.currencies (code),
  exchange_rate        numeric(18, 6) check (exchange_rate is null or exchange_rate > 0),
  incurred_on          date not null,
  paid_from_account_id uuid,
  reference            text check (reference is null or char_length(reference) <= 100),
  status               text not null default 'recorded' check (status in ('recorded', 'reversed')),
  journal_entry_id     uuid,
  reversed_at          timestamptz,
  reversed_by          uuid references public.profiles (id) on delete set null,
  reversal_reason      text,
  reversal_entry_id    uuid,
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  foreign key (category_id, company_id) references public.expense_categories (id, company_id),
  foreign key (supplier_id, company_id) references public.suppliers (id, company_id),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id),
  foreign key (client_id, company_id) references public.clients (id, company_id),
  foreign key (paid_from_account_id, company_id) references public.ledger_accounts (id, company_id),
  foreign key (journal_entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (reversal_entry_id, company_id) references public.journal_entries (id, company_id),
  unique (company_id, expense_number),
  unique (id, company_id),
  check (not is_disbursement or client_id is not null),
  check (paid_from_account_id is not null or supplier_id is not null)
);
comment on column public.expenses.is_disbursement is
  'Paid on behalf of a client (e.g. duties): posts to recoverable client disbursements, not to expenses or revenue.';
comment on column public.expenses.paid_from_account_id is 'Cash/bank/momo account if paid now; null = owed to the supplier (accounts payable).';
create index expenses_shipment_idx on public.expenses (shipment_id) where shipment_id is not null;
create index expenses_supplier_idx on public.expenses (supplier_id) where supplier_id is not null;

create table public.supplier_payments (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  payment_number       text not null default '',
  supplier_id          uuid not null,
  paid_on              date not null,
  amount               numeric(18, 2) not null check (amount > 0),
  currency             char(3) not null default 'GHS' references public.currencies (code),
  exchange_rate        numeric(18, 6) check (exchange_rate is null or exchange_rate > 0),
  method               text not null check (method in ('cash', 'bank_transfer', 'mobile_money', 'cheque', 'card')),
  reference            text check (reference is null or char_length(reference) <= 100),
  paid_from_account_id uuid not null,
  notes                text check (notes is null or char_length(notes) <= 1000),
  status               text not null default 'recorded' check (status in ('recorded', 'reversed')),
  journal_entry_id     uuid,
  reversed_at          timestamptz,
  reversed_by          uuid references public.profiles (id) on delete set null,
  reversal_reason      text,
  reversal_entry_id    uuid,
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  foreign key (supplier_id, company_id) references public.suppliers (id, company_id),
  foreign key (paid_from_account_id, company_id) references public.ledger_accounts (id, company_id),
  foreign key (journal_entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (reversal_entry_id, company_id) references public.journal_entries (id, company_id),
  unique (company_id, payment_number),
  unique (id, company_id)
);
create index supplier_payments_supplier_idx on public.supplier_payments (supplier_id);

-- ===========================================================================
-- 4. Helpers
-- ===========================================================================
create function app.to_base(p_amount numeric, p_rate numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(p_amount * p_rate, 2);
$$;

create function app.require_cash_account(p_account_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.ledger_accounts a where a.id = p_account_id and a.account_type = 'asset' and a.is_active
                 and a.system_key is distinct from 'accounts_receivable' and a.system_key is distinct from 'disbursements_recoverable') then
    raise exception 'Choose an active cash, bank or mobile money account' using errcode = 'check_violation';
  end if;
end;
$$;

-- ===========================================================================
-- 5. Invoice triggers
-- ===========================================================================
create function app.invoices_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.invoice_number := null;
    new.drafted_by := (select auth.uid());
    new.subtotal_services := 0; new.subtotal_disbursements := 0; new.tax_total := 0; new.total := 0; new.amount_paid := 0;
  elsif tg_op = 'DELETE' then
    if not exists (select 1 from public.companies where id = old.company_id) then return old; end if;
    if old.status <> 'draft' then
      raise exception 'Only draft invoices can be deleted; void issued invoices instead' using errcode = 'insufficient_privilege';
    end if;
    return old;
  elsif not app.in_finance_rpc() then
    -- Direct API edits: draft invoices only, and never the controlled columns.
    if old.status <> 'draft' then
      raise exception 'Only draft invoices can be edited' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if new.shipment_id is not null
     and (tg_op = 'INSERT' or new.shipment_id is distinct from old.shipment_id or new.client_id is distinct from old.client_id)
     and not exists (select 1 from public.shipments s where s.id = new.shipment_id and s.client_id = new.client_id) then
    raise exception 'The shipment belongs to a different client' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger invoices_guard before insert or update or delete on public.invoices
  for each row execute function app.invoices_guard();

create function app.invoice_items_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_account public.ledger_accounts;
begin
  select status into v_status from public.invoices where id = coalesce(new.invoice_id, old.invoice_id);
  if tg_op = 'DELETE' and v_status is null then return old; end if;  -- cascade
  if v_status <> 'draft' then
    raise exception 'Lines can only change while the invoice is a draft' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' and new.invoice_id is distinct from old.invoice_id then
    raise exception 'A line cannot move to another invoice' using errcode = 'integrity_constraint_violation';
  end if;

  if new.account_id is null then
    new.account_id := app.system_account(new.company_id,
      case new.item_type when 'service' then 'revenue_forwarding' else 'disbursements_recoverable' end);
  end if;
  select * into v_account from public.ledger_accounts where id = new.account_id;
  -- Core rule: disbursements are never revenue, and revenue lines must hit revenue.
  if new.item_type = 'service' and v_account.account_type <> 'revenue' then
    raise exception 'Service lines must use a revenue account' using errcode = 'check_violation';
  end if;
  if new.item_type = 'disbursement' and v_account.system_key is distinct from 'disbursements_recoverable' then
    raise exception 'Disbursement lines must use the recoverable client disbursements account, never revenue'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger invoice_items_guard before insert or update or delete on public.invoice_items
  for each row execute function app.invoice_items_guard();

create function app.invoice_items_recalc()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice uuid := coalesce(new.invoice_id, old.invoice_id);
begin
  if not exists (select 1 from public.invoices where id = v_invoice) then return null; end if;
  update public.invoices i set
    subtotal_services = t.services,
    subtotal_disbursements = t.disbursements,
    tax_total = t.tax,
    total = t.services + t.disbursements + t.tax
  from (
    select coalesce(sum(amount) filter (where item_type = 'service'), 0) as services,
           coalesce(sum(amount) filter (where item_type = 'disbursement'), 0) as disbursements,
           coalesce(sum(tax_amount), 0) as tax
    from public.invoice_items where invoice_id = v_invoice
  ) t
  where i.id = v_invoice;
  return null;
end;
$$;

create trigger invoice_items_recalc after insert or update or delete on public.invoice_items
  for each row execute function app.invoice_items_recalc();

-- ===========================================================================
-- 6. Invoice workflow RPCs
-- ===========================================================================
create function app.lock_invoice(p_invoice_id uuid, p_permission text)
returns public.invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.invoices;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  select * into v from public.invoices where id = p_invoice_id for update;
  if not found or not app.has_permission(v.company_id, p_permission) then
    raise exception 'Invoice not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  return v;
end;
$$;

create function public.submit_invoice(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.invoices := app.lock_invoice(p_invoice_id, 'invoices.draft');
begin
  if v.status <> 'draft' then
    raise exception 'Only draft invoices can be submitted' using errcode = 'check_violation';
  end if;
  if v.total <= 0 then
    raise exception 'An invoice needs at least one line with a positive amount' using errcode = 'check_violation';
  end if;
  perform set_config('app.finance_rpc', 'on', true);
  update public.invoices set status = 'pending_approval', submitted_at = now(), rejection_reason = null where id = p_invoice_id;
  perform set_config('app.finance_rpc', '', true);
end;
$$;

create function public.approve_invoice(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.invoices := app.lock_invoice(p_invoice_id, 'invoices.approve');
begin
  if v.status <> 'pending_approval' then
    raise exception 'Only invoices pending approval can be approved' using errcode = 'check_violation';
  end if;
  -- Separation of duties: the drafter never approves their own invoice.
  if v.drafted_by = (select auth.uid()) then
    raise exception 'You cannot approve an invoice you drafted' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('app.finance_rpc', 'on', true);
  update public.invoices set status = 'approved', approved_by = (select auth.uid()), approved_at = now() where id = p_invoice_id;
  perform set_config('app.finance_rpc', '', true);
end;
$$;

create function public.reject_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.invoices := app.lock_invoice(p_invoice_id, 'invoices.approve');
begin
  if v.status not in ('pending_approval', 'approved') then
    raise exception 'Only invoices pending approval or approved (not issued) can be sent back' using errcode = 'check_violation';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then
    raise exception 'A reason is required' using errcode = 'check_violation';
  end if;
  perform set_config('app.finance_rpc', 'on', true);
  update public.invoices set status = 'draft', rejection_reason = left(btrim(p_reason), 500),
    approved_by = null, approved_at = null, submitted_at = null where id = p_invoice_id;
  perform set_config('app.finance_rpc', '', true);
end;
$$;

-- Issue: allocate the gap-free number, fix the rate and dates, post the journal.
create function public.issue_invoice(p_invoice_id uuid, p_issue_date date default null, p_exchange_rate numeric default null)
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
  v_rate := app.resolve_rate(v.company_id, v.currency, v_date, p_exchange_rate);
  v_number := app.next_document_number(v.company_id, 'invoice', 'INV', v_date);
  -- Due date: explicit, else the client's credit terms (Phase 2), else on receipt.
  select payment_terms_days into v_terms from public.client_credit_terms where client_id = v.client_id;

  -- Credit each line's account (grouped), tax to output tax; debit receivables with the exact sum.
  with credits as (
    select it.account_id, sum(app.to_base(it.amount, v_rate)) as base
    from public.invoice_items it where it.invoice_id = p_invoice_id group by it.account_id
    union all
    select app.system_account(v.company_id, 'tax_output'), sum(app.to_base(it.tax_amount, v_rate))
    from public.invoice_items it where it.invoice_id = p_invoice_id having sum(it.tax_amount) > 0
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

-- Void: only issued invoices with no active payment allocations; reverses the journal.
create function public.void_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.invoices := app.lock_invoice(p_invoice_id, 'invoices.approve');
  v_entry uuid;
begin
  if v.status <> 'issued' then
    raise exception 'Only issued, unpaid invoices can be voided (reverse payments first)' using errcode = 'check_violation';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then
    raise exception 'A reason is required' using errcode = 'check_violation';
  end if;
  v_entry := app.reverse_entry(v.journal_entry_id, btrim(p_reason), 'invoice_void');
  perform set_config('app.finance_rpc', 'on', true);
  update public.invoices set status = 'voided', voided_by = (select auth.uid()), voided_at = now(),
    void_reason = left(btrim(p_reason), 500), void_journal_entry_id = v_entry where id = p_invoice_id;
  perform set_config('app.finance_rpc', '', true);
end;
$$;

-- ===========================================================================
-- 7. Money documents: number, rate, posting on insert; immutable afterwards
-- ===========================================================================
create function app.client_payments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_cash_account(new.deposit_account_id);
  new.exchange_rate := app.resolve_rate(new.company_id, new.currency, new.received_on, new.exchange_rate);
  new.receipt_number := app.next_document_number(new.company_id, 'receipt', 'RCT', new.received_on);
  new.status := 'recorded';
  new.journal_entry_id := null; new.reversed_at := null; new.reversed_by := null; new.reversal_reason := null; new.reversal_entry_id := null;
  new.created_by := (select auth.uid());
  return new;
end;
$$;

-- Dr cash/bank, Cr receivables (an unallocated balance is a client credit on account).
create function app.client_payments_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base numeric := app.to_base(new.amount, new.exchange_rate);
  v_entry uuid;
begin
  v_entry := app.post_system_entry(new.company_id, new.received_on, 'Receipt ' || new.receipt_number, 'client_payment', new.id,
    new.currency, new.exchange_rate, jsonb_build_array(
      jsonb_build_object('account_id', new.deposit_account_id, 'debit', v_base, 'client_id', new.client_id),
      jsonb_build_object('account_id', app.system_account(new.company_id, 'accounts_receivable'), 'credit', v_base, 'client_id', new.client_id)));
  perform set_config('app.finance_rpc', 'on', true);
  update public.client_payments set journal_entry_id = v_entry where id = new.id;
  perform set_config('app.finance_rpc', '', true);
  return null;
end;
$$;

create function app.expenses_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.paid_from_account_id is not null then
    perform app.require_cash_account(new.paid_from_account_id);
  end if;
  if new.is_disbursement and new.shipment_id is not null
     and not exists (select 1 from public.shipments s where s.id = new.shipment_id and s.client_id = new.client_id) then
    raise exception 'The shipment belongs to a different client' using errcode = 'check_violation';
  end if;
  new.exchange_rate := app.resolve_rate(new.company_id, new.currency, new.incurred_on, new.exchange_rate);
  new.expense_number := app.next_document_number(new.company_id, 'expense', 'EXPN', new.incurred_on);
  new.status := 'recorded';
  new.journal_entry_id := null; new.reversed_at := null; new.reversed_by := null; new.reversal_reason := null; new.reversal_entry_id := null;
  new.created_by := (select auth.uid());
  return new;
end;
$$;

-- Dr expense category account (or recoverable disbursements), Cr cash/bank or payables.
create function app.expenses_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base numeric := app.to_base(new.amount, new.exchange_rate);
  v_debit uuid;
  v_credit uuid;
  v_entry uuid;
begin
  v_debit := case when new.is_disbursement then app.system_account(new.company_id, 'disbursements_recoverable')
                  else (select ledger_account_id from public.expense_categories where id = new.category_id) end;
  v_credit := coalesce(new.paid_from_account_id, app.system_account(new.company_id, 'accounts_payable'));
  v_entry := app.post_system_entry(new.company_id, new.incurred_on, 'Expense ' || new.expense_number || ': ' || new.description,
    'expense', new.id, new.currency, new.exchange_rate, jsonb_build_array(
      jsonb_build_object('account_id', v_debit, 'debit', v_base, 'client_id', new.client_id, 'shipment_id', new.shipment_id, 'supplier_id', new.supplier_id),
      jsonb_build_object('account_id', v_credit, 'credit', v_base, 'supplier_id', new.supplier_id)));
  perform set_config('app.finance_rpc', 'on', true);
  update public.expenses set journal_entry_id = v_entry where id = new.id;
  perform set_config('app.finance_rpc', '', true);
  return null;
end;
$$;

create function app.supplier_payments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_cash_account(new.paid_from_account_id);
  new.exchange_rate := app.resolve_rate(new.company_id, new.currency, new.paid_on, new.exchange_rate);
  new.payment_number := app.next_document_number(new.company_id, 'supplier_payment', 'PAY', new.paid_on);
  new.status := 'recorded';
  new.journal_entry_id := null; new.reversed_at := null; new.reversed_by := null; new.reversal_reason := null; new.reversal_entry_id := null;
  new.created_by := (select auth.uid());
  return new;
end;
$$;

-- Dr payables, Cr cash/bank.
create function app.supplier_payments_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base numeric := app.to_base(new.amount, new.exchange_rate);
  v_entry uuid;
begin
  v_entry := app.post_system_entry(new.company_id, new.paid_on, 'Supplier payment ' || new.payment_number, 'supplier_payment', new.id,
    new.currency, new.exchange_rate, jsonb_build_array(
      jsonb_build_object('account_id', app.system_account(new.company_id, 'accounts_payable'), 'debit', v_base, 'supplier_id', new.supplier_id),
      jsonb_build_object('account_id', new.paid_from_account_id, 'credit', v_base, 'supplier_id', new.supplier_id)));
  perform set_config('app.finance_rpc', 'on', true);
  update public.supplier_payments set journal_entry_id = v_entry where id = new.id;
  perform set_config('app.finance_rpc', '', true);
  return null;
end;
$$;

-- Recorded money documents are immutable except through finance RPCs; never deleted.
create function app.money_document_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.companies where id = old.company_id) then return old; end if;
    raise exception '% records cannot be deleted; reverse them instead', tg_table_name using errcode = 'insufficient_privilege';
  end if;
  if not app.in_finance_rpc() then
    raise exception '% records cannot be edited; reverse them instead', tg_table_name using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

-- Allocations: same client and currency, within the payment's unallocated
-- amount and the invoice's balance; keeps the invoice paid status in step.
create function app.payment_allocations_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.client_payments;
  v_inv public.invoices;
  v_allocated numeric;
begin
  select * into v_pay from public.client_payments where id = new.payment_id for update;
  select * into v_inv from public.invoices where id = new.invoice_id for update;
  if v_pay.status <> 'recorded' then
    raise exception 'The payment has been reversed' using errcode = 'check_violation';
  end if;
  if v_inv.status not in ('issued', 'partially_paid') then
    raise exception 'Payments can only be allocated to issued, unpaid invoices' using errcode = 'check_violation';
  end if;
  if v_inv.client_id <> v_pay.client_id then
    raise exception 'The invoice belongs to a different client' using errcode = 'check_violation';
  end if;
  if v_inv.currency <> v_pay.currency then
    raise exception 'Payment and invoice currencies differ' using errcode = 'check_violation';
  end if;
  select coalesce(sum(amount), 0) into v_allocated from public.payment_allocations where payment_id = new.payment_id and reversed_at is null;
  if v_allocated + new.amount > v_pay.amount then
    raise exception 'Allocation exceeds the unallocated payment amount (% left)', v_pay.amount - v_allocated using errcode = 'check_violation';
  end if;
  if new.amount > v_inv.balance_due then
    raise exception 'Allocation exceeds the invoice balance due (%)', v_inv.balance_due using errcode = 'check_violation';
  end if;
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.reversed_at := null;
  new.fx_journal_entry_id := null;
  return new;
end;
$$;

create function app.refresh_invoice_paid(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric;
begin
  select coalesce(sum(amount), 0) into v_paid from public.payment_allocations where invoice_id = p_invoice_id and reversed_at is null;
  perform set_config('app.finance_rpc', 'on', true);
  update public.invoices set amount_paid = v_paid,
    status = case when status in ('issued', 'partially_paid', 'paid') then
                    case when v_paid = 0 then 'issued' when v_paid >= total then 'paid' else 'partially_paid' end
                  else status end
  where id = p_invoice_id;
  perform set_config('app.finance_rpc', '', true);
end;
$$;

-- Receivables are carried in the base currency at the invoice's rate and
-- relieved at the payment's rate; the difference on the allocated amount is
-- a realised exchange gain (payment rate higher) or loss (lower).
create function app.payment_allocations_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.client_payments;
  v_inv public.invoices;
  v_diff numeric;
  v_ar uuid;
  v_entry uuid;
begin
  select * into v_pay from public.client_payments where id = new.payment_id;
  select * into v_inv from public.invoices where id = new.invoice_id;
  v_diff := app.to_base(new.amount, v_pay.exchange_rate) - app.to_base(new.amount, v_inv.exchange_rate);
  if v_diff <> 0 then
    v_ar := app.system_account(new.company_id, 'accounts_receivable');
    v_entry := app.post_system_entry(new.company_id, v_pay.received_on,
      'Exchange difference: receipt ' || v_pay.receipt_number || ' against invoice ' || v_inv.invoice_number,
      'fx_difference', new.id, app.base_currency(new.company_id), 1,
      case when v_diff > 0 then jsonb_build_array(
             jsonb_build_object('account_id', v_ar, 'debit', v_diff, 'client_id', v_inv.client_id),
             jsonb_build_object('account_id', app.system_account(new.company_id, 'fx_gain'), 'credit', v_diff, 'client_id', v_inv.client_id))
           else jsonb_build_array(
             jsonb_build_object('account_id', app.system_account(new.company_id, 'fx_loss'), 'debit', -v_diff, 'client_id', v_inv.client_id),
             jsonb_build_object('account_id', v_ar, 'credit', -v_diff, 'client_id', v_inv.client_id)) end);
    perform set_config('app.finance_rpc', 'on', true);
    update public.payment_allocations set fx_journal_entry_id = v_entry where id = new.id;
    perform set_config('app.finance_rpc', '', true);
  end if;
  perform app.refresh_invoice_paid(new.invoice_id);
  return null;
end;
$$;

-- ===========================================================================
-- 8. Reversal RPCs
-- ===========================================================================
create function public.reverse_client_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.client_payments;
  v_entry uuid;
  v_inv uuid;
begin
  select * into v from public.client_payments where id = p_payment_id for update;
  if not found or not app.has_permission(v.company_id, 'finance.manage') then
    raise exception 'Payment not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'recorded' then raise exception 'The payment is already reversed' using errcode = 'check_violation'; end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then raise exception 'A reason is required' using errcode = 'check_violation'; end if;
  v_entry := app.reverse_entry(v.journal_entry_id, btrim(p_reason), 'client_payment_reversal');
  perform app.reverse_entry(a.fx_journal_entry_id, btrim(p_reason), 'fx_difference_reversal')
    from public.payment_allocations a
   where a.payment_id = p_payment_id and a.reversed_at is null and a.fx_journal_entry_id is not null;
  perform set_config('app.finance_rpc', 'on', true);
  update public.payment_allocations set reversed_at = now() where payment_id = p_payment_id and reversed_at is null;
  update public.client_payments set status = 'reversed', reversed_at = now(), reversed_by = (select auth.uid()),
    reversal_reason = left(btrim(p_reason), 500), reversal_entry_id = v_entry where id = p_payment_id;
  perform set_config('app.finance_rpc', '', true);
  for v_inv in select distinct invoice_id from public.payment_allocations where payment_id = p_payment_id loop
    perform app.refresh_invoice_paid(v_inv);
  end loop;
end;
$$;

create function public.reverse_expense(p_expense_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.expenses;
  v_entry uuid;
begin
  select * into v from public.expenses where id = p_expense_id for update;
  if not found or not app.has_permission(v.company_id, 'finance.manage') then
    raise exception 'Expense not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'recorded' then raise exception 'The expense is already reversed' using errcode = 'check_violation'; end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then raise exception 'A reason is required' using errcode = 'check_violation'; end if;
  v_entry := app.reverse_entry(v.journal_entry_id, btrim(p_reason), 'expense_reversal');
  perform set_config('app.finance_rpc', 'on', true);
  update public.expenses set status = 'reversed', reversed_at = now(), reversed_by = (select auth.uid()),
    reversal_reason = left(btrim(p_reason), 500), reversal_entry_id = v_entry where id = p_expense_id;
  perform set_config('app.finance_rpc', '', true);
end;
$$;

create function public.reverse_supplier_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.supplier_payments;
  v_entry uuid;
begin
  select * into v from public.supplier_payments where id = p_payment_id for update;
  if not found or not app.has_permission(v.company_id, 'finance.manage') then
    raise exception 'Payment not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'recorded' then raise exception 'The payment is already reversed' using errcode = 'check_violation'; end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then raise exception 'A reason is required' using errcode = 'check_violation'; end if;
  v_entry := app.reverse_entry(v.journal_entry_id, btrim(p_reason), 'supplier_payment_reversal');
  perform set_config('app.finance_rpc', 'on', true);
  update public.supplier_payments set status = 'reversed', reversed_at = now(), reversed_by = (select auth.uid()),
    reversal_reason = left(btrim(p_reason), 500), reversal_entry_id = v_entry where id = p_payment_id;
  perform set_config('app.finance_rpc', '', true);
end;
$$;

-- ===========================================================================
-- 9. Trigger wiring
-- ===========================================================================
create trigger client_payments_before_insert before insert on public.client_payments for each row execute function app.client_payments_before_insert();
create trigger client_payments_post after insert on public.client_payments for each row execute function app.client_payments_post();
create trigger client_payments_guard before update or delete on public.client_payments for each row execute function app.money_document_guard();

create trigger expenses_before_insert before insert on public.expenses for each row execute function app.expenses_before_insert();
create trigger expenses_post after insert on public.expenses for each row execute function app.expenses_post();
create trigger expenses_guard before update or delete on public.expenses for each row execute function app.money_document_guard();

create trigger supplier_payments_before_insert before insert on public.supplier_payments for each row execute function app.supplier_payments_before_insert();
create trigger supplier_payments_post after insert on public.supplier_payments for each row execute function app.supplier_payments_post();
create trigger supplier_payments_guard before update or delete on public.supplier_payments for each row execute function app.money_document_guard();

create trigger payment_allocations_before_insert before insert on public.payment_allocations for each row execute function app.payment_allocations_before_insert();
create trigger payment_allocations_after after insert on public.payment_allocations for each row execute function app.payment_allocations_after();
create trigger payment_allocations_guard before update or delete on public.payment_allocations for each row execute function app.money_document_guard();

create trigger invoices_set_updated_at before update on public.invoices for each row execute function app.set_updated_at();
create trigger invoice_items_set_updated_at before update on public.invoice_items for each row execute function app.set_updated_at();
create trigger invoices_lock_company before update on public.invoices for each row execute function app.prevent_company_change();
create trigger invoice_items_lock_company before update on public.invoice_items for each row execute function app.prevent_company_change();

create trigger invoices_audit after insert or update or delete on public.invoices for each row execute function app.audit_row_change();
create trigger invoice_items_audit after insert or update or delete on public.invoice_items for each row execute function app.audit_row_change();
create trigger client_payments_audit after insert or update on public.client_payments for each row execute function app.audit_row_change();
create trigger payment_allocations_audit after insert or update on public.payment_allocations for each row execute function app.audit_row_change();
create trigger expenses_audit after insert or update on public.expenses for each row execute function app.audit_row_change();
create trigger supplier_payments_audit after insert or update on public.supplier_payments for each row execute function app.audit_row_change();

-- ===========================================================================
-- 10. Privileges and RLS
-- ===========================================================================
revoke all on function app.to_base(numeric, numeric), app.require_cash_account(uuid), app.invoices_guard(), app.invoice_items_guard(),
  app.invoice_items_recalc(), app.lock_invoice(uuid, text), app.client_payments_before_insert(), app.client_payments_post(),
  app.expenses_before_insert(), app.expenses_post(), app.supplier_payments_before_insert(), app.supplier_payments_post(),
  app.money_document_guard(), app.payment_allocations_before_insert(), app.refresh_invoice_paid(uuid), app.payment_allocations_after()
from public, anon, authenticated;
grant execute on function app.to_base(numeric, numeric) to authenticated, service_role;

revoke all on function public.submit_invoice(uuid), public.approve_invoice(uuid), public.reject_invoice(uuid, text),
  public.issue_invoice(uuid, date, numeric), public.void_invoice(uuid, text), public.reverse_client_payment(uuid, text),
  public.reverse_expense(uuid, text), public.reverse_supplier_payment(uuid, text) from public, anon;
grant execute on function public.submit_invoice(uuid), public.approve_invoice(uuid), public.reject_invoice(uuid, text),
  public.issue_invoice(uuid, date, numeric), public.void_invoice(uuid, text), public.reverse_client_payment(uuid, text),
  public.reverse_expense(uuid, text), public.reverse_supplier_payment(uuid, text) to authenticated;

alter table public.invoices            enable row level security;
alter table public.invoice_items       enable row level security;
alter table public.client_payments     enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.expenses            enable row level security;
alter table public.supplier_payments   enable row level security;
revoke all on public.invoices, public.invoice_items, public.client_payments, public.payment_allocations,
  public.expenses, public.supplier_payments from anon, authenticated;

-- invoices: drafting fields only; workflow, numbering and totals via RPCs/triggers.
grant select, delete on public.invoices to authenticated;
grant insert (company_id, client_id, shipment_id, currency, due_date, notes) on public.invoices to authenticated;
grant update (client_id, shipment_id, currency, due_date, notes) on public.invoices to authenticated;
create policy invoices_select on public.invoices for select to authenticated
  using (app.has_permission(company_id, 'invoices.view') or app.has_permission(company_id, 'finance.view'));
create policy invoices_insert on public.invoices for insert to authenticated with check (app.has_permission(company_id, 'invoices.draft'));
create policy invoices_update on public.invoices for update to authenticated
  using (app.has_permission(company_id, 'invoices.draft')) with check (app.has_permission(company_id, 'invoices.draft'));
create policy invoices_delete on public.invoices for delete to authenticated
  using (status = 'draft' and app.has_permission(company_id, 'invoices.draft'));

grant select, delete on public.invoice_items to authenticated;
grant insert (company_id, invoice_id, item_type, description, quantity, unit_price, tax_rate, account_id, sort_order) on public.invoice_items to authenticated;
grant update (item_type, description, quantity, unit_price, tax_rate, account_id, sort_order) on public.invoice_items to authenticated;
create policy invoice_items_select on public.invoice_items for select to authenticated
  using (app.has_permission(company_id, 'invoices.view') or app.has_permission(company_id, 'finance.view'));
create policy invoice_items_insert on public.invoice_items for insert to authenticated with check (app.has_permission(company_id, 'invoices.draft'));
create policy invoice_items_update on public.invoice_items for update to authenticated
  using (app.has_permission(company_id, 'invoices.draft')) with check (app.has_permission(company_id, 'invoices.draft'));
create policy invoice_items_delete on public.invoice_items for delete to authenticated using (app.has_permission(company_id, 'invoices.draft'));

grant select on public.client_payments to authenticated;
grant insert (company_id, client_id, received_on, amount, currency, exchange_rate, method, reference, deposit_account_id, notes)
  on public.client_payments to authenticated;
create policy client_payments_select on public.client_payments for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy client_payments_insert on public.client_payments for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.payment_allocations to authenticated;
grant insert (company_id, payment_id, invoice_id, amount) on public.payment_allocations to authenticated;
create policy payment_allocations_select on public.payment_allocations for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy payment_allocations_insert on public.payment_allocations for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.expenses to authenticated;
grant insert (company_id, category_id, supplier_id, shipment_id, client_id, is_disbursement, description, amount, currency,
  exchange_rate, incurred_on, paid_from_account_id, reference) on public.expenses to authenticated;
create policy expenses_select on public.expenses for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy expenses_insert on public.expenses for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));

grant select on public.supplier_payments to authenticated;
grant insert (company_id, supplier_id, paid_on, amount, currency, exchange_rate, method, reference, paid_from_account_id, notes)
  on public.supplier_payments to authenticated;
create policy supplier_payments_select on public.supplier_payments for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy supplier_payments_insert on public.supplier_payments for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
