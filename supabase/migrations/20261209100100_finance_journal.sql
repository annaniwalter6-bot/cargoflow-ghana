-- CargoFlow Ghana — Phase 3, migration B: double-entry journal.
--
-- Amounts on journal lines are in the company's BASE currency (GHS); each
-- entry records the transaction currency and the exchange rate used, so the
-- historical rate is preserved. Posted entries are immutable: corrections are
-- made with a reversal entry (and, if needed, a new entry), never by editing
-- or deleting. Every posted entry must balance (debits = credits > 0, ≥ 2 lines),
-- checked when posting AND by a deferred constraint trigger at commit.

create table public.journal_entries (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  entry_number         text,
  entry_date           date not null,
  description          text not null check (char_length(btrim(description)) between 2 and 500),
  source_type          text not null default 'manual' check (source_type in (
                         'manual', 'invoice', 'invoice_void', 'client_payment', 'client_payment_reversal',
                         'supplier_payment', 'supplier_payment_reversal', 'expense', 'expense_reversal',
                         'fx_difference', 'fx_difference_reversal', 'reversal')),
  source_id            uuid,
  currency             char(3) not null references public.currencies (code),
  exchange_rate        numeric(18, 6) not null default 1 check (exchange_rate > 0),
  status               text not null default 'draft' check (status in ('draft', 'posted')),
  posted_at            timestamptz,
  posted_by            uuid references public.profiles (id) on delete set null,
  reversal_of_id       uuid,
  reversed_by_entry_id uuid,
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, company_id),
  unique (company_id, entry_number),
  foreign key (reversal_of_id, company_id) references public.journal_entries (id, company_id),
  foreign key (reversed_by_entry_id, company_id) references public.journal_entries (id, company_id),
  check (status = 'draft' or (entry_number is not null and posted_at is not null))
);
create index journal_entries_company_date_idx on public.journal_entries (company_id, entry_date);
create index journal_entries_source_idx on public.journal_entries (source_type, source_id);

create table public.journal_lines (
  id          bigint generated always as identity primary key,
  company_id  uuid not null references public.companies (id) on delete cascade,
  entry_id    uuid not null,
  account_id  uuid not null,
  debit       numeric(18, 2) not null default 0 check (debit >= 0),
  credit      numeric(18, 2) not null default 0 check (credit >= 0),
  description text check (description is null or char_length(description) <= 300),
  client_id   uuid,
  supplier_id uuid,
  shipment_id uuid,
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id) on delete cascade,
  foreign key (account_id, company_id) references public.ledger_accounts (id, company_id),
  foreign key (client_id, company_id) references public.clients (id, company_id),
  foreign key (supplier_id, company_id) references public.suppliers (id, company_id),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id),
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);
comment on table public.journal_lines is 'Base-currency debit/credit lines; client/supplier/shipment tags feed sub-ledgers and profitability.';
create index journal_lines_entry_idx on public.journal_lines (entry_id);
create index journal_lines_account_idx on public.journal_lines (account_id);
create index journal_lines_shipment_idx on public.journal_lines (shipment_id) where shipment_id is not null;
create index journal_lines_client_idx on public.journal_lines (client_id) where client_id is not null;

-- ===========================================================================
-- Balance check, posting, reversal
-- ===========================================================================
create function app.assert_entry_balanced(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lines int;
  v_debit numeric;
  v_credit numeric;
begin
  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0)
    into v_lines, v_debit, v_credit
  from public.journal_lines where entry_id = p_entry_id;
  if v_lines < 2 or v_debit <> v_credit or v_debit = 0 then
    raise exception 'Journal entry is not balanced (lines %, debits %, credits %)', v_lines, v_debit, v_credit
      using errcode = 'check_violation';
  end if;
end;
$$;

-- Deferred safety net: a posted entry must balance at commit time.
create function app.journal_entry_balanced_at_commit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.journal_entries where id = new.id and status = 'posted') then
    perform app.assert_entry_balanced(new.id);
  end if;
  return null;
end;
$$;

create constraint trigger journal_entries_balanced
  after insert or update on public.journal_entries
  deferrable initially deferred
  for each row execute function app.journal_entry_balanced_at_commit();

create function app.journal_entries_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' and not app.in_finance_rpc() then
      raise exception 'Entries are created as drafts and posted with post_journal_entry()' using errcode = 'check_violation';
    end if;
    new.exchange_rate := app.resolve_rate(new.company_id, new.currency, new.entry_date, new.exchange_rate);
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not exists (select 1 from public.companies where id = old.company_id) then return old; end if;  -- cascade
    if old.status = 'posted' then
      raise exception 'Posted journal entries cannot be deleted; reverse them instead' using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;

  -- UPDATE
  if old.status = 'posted' then
    -- Only the reversal link may be set, once, by a finance RPC.
    if app.in_finance_rpc() and old.reversed_by_entry_id is null and new.reversed_by_entry_id is not null
       and (to_jsonb(new) - 'reversed_by_entry_id' - 'updated_at') = (to_jsonb(old) - 'reversed_by_entry_id' - 'updated_at') then
      return new;
    end if;
    raise exception 'Posted journal entries are immutable; post a reversal instead' using errcode = 'insufficient_privilege';
  end if;
  if new.status = 'posted' then
    if not app.in_finance_rpc() then
      raise exception 'Use post_journal_entry() to post' using errcode = 'insufficient_privilege';
    end if;
    perform app.assert_entry_balanced(new.id);
    new.posted_at := now();
    new.posted_by := (select auth.uid());
  end if;
  if new.created_by is distinct from old.created_by or new.source_type is distinct from old.source_type
     or new.source_id is distinct from old.source_id then
    raise exception 'created_by and source cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  new.exchange_rate := app.resolve_rate(new.company_id, new.currency, new.entry_date, new.exchange_rate);
  return new;
end;
$$;

create trigger journal_entries_guard before insert or update or delete on public.journal_entries
  for each row execute function app.journal_entries_guard();

create function app.journal_lines_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select status into v_status from public.journal_entries where id = coalesce(new.entry_id, old.entry_id);
  if tg_op = 'DELETE' and v_status is null then return old; end if;  -- cascade
  if v_status <> 'draft' then
    raise exception 'Lines of a posted journal entry cannot be changed' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if not exists (select 1 from public.ledger_accounts a where a.id = new.account_id and a.is_active) then
    raise exception 'Postings require an active account' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger journal_lines_guard before insert or update or delete on public.journal_lines
  for each row execute function app.journal_lines_guard();

-- Internal: create and post a balanced entry from JSON lines
--   [{account_id, debit, credit, description, client_id, supplier_id, shipment_id}]
-- Zero lines are skipped. Called by finance RPCs/triggers only.
create function app.post_system_entry(
  p_company_id uuid, p_entry_date date, p_description text, p_source_type text, p_source_id uuid,
  p_currency char(3), p_rate numeric, p_lines jsonb, p_reversal_of uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_line jsonb;
begin
  perform set_config('app.finance_rpc', 'on', true);
  insert into public.journal_entries (company_id, entry_date, description, source_type, source_id, currency, exchange_rate, reversal_of_id)
  values (p_company_id, p_entry_date, left(p_description, 500), p_source_type, p_source_id, p_currency, p_rate, p_reversal_of)
  returning id into v_id;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    if coalesce((v_line ->> 'debit')::numeric, 0) <> 0 or coalesce((v_line ->> 'credit')::numeric, 0) <> 0 then
      insert into public.journal_lines (company_id, entry_id, account_id, debit, credit, description, client_id, supplier_id, shipment_id)
      values (p_company_id, v_id, (v_line ->> 'account_id')::uuid,
              coalesce((v_line ->> 'debit')::numeric, 0), coalesce((v_line ->> 'credit')::numeric, 0),
              v_line ->> 'description', (v_line ->> 'client_id')::uuid, (v_line ->> 'supplier_id')::uuid,
              (v_line ->> 'shipment_id')::uuid);
    end if;
  end loop;
  update public.journal_entries
     set status = 'posted', entry_number = app.next_document_number(p_company_id, 'journal', 'JE', p_entry_date)
   where id = v_id;
  perform set_config('app.finance_rpc', '', true);
  return v_id;
end;
$$;

-- Internal: mirror an entry (debits ↔ credits) and link both ways.
create function app.reverse_entry(p_entry_id uuid, p_reason text, p_source_type text, p_on date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.journal_entries;
  v_new uuid;
begin
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if v_entry.status <> 'posted' then
    raise exception 'Only posted entries can be reversed' using errcode = 'check_violation';
  end if;
  if v_entry.reversed_by_entry_id is not null then
    raise exception 'This entry has already been reversed' using errcode = 'check_violation';
  end if;
  v_new := app.post_system_entry(
    v_entry.company_id,
    coalesce(p_on, (now() at time zone 'Africa/Accra')::date),
    'Reversal of ' || v_entry.entry_number || ': ' || p_reason,
    p_source_type, v_entry.source_id, v_entry.currency, v_entry.exchange_rate,
    (select jsonb_agg(jsonb_build_object('account_id', l.account_id, 'debit', l.credit, 'credit', l.debit,
            'description', l.description, 'client_id', l.client_id, 'supplier_id', l.supplier_id, 'shipment_id', l.shipment_id))
       from public.journal_lines l where l.entry_id = p_entry_id),
    p_entry_id);
  perform set_config('app.finance_rpc', 'on', true);
  update public.journal_entries set reversed_by_entry_id = v_new where id = p_entry_id;
  perform set_config('app.finance_rpc', '', true);
  return v_new;
end;
$$;

-- Public RPCs (manual journals). System-generated entries are reversed only
-- through their source document (invoice void, payment/expense reversal).
create function public.post_journal_entry(p_entry_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.journal_entries;
  v_number text;
begin
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found or not app.has_permission(v_entry.company_id, 'finance.manage') then
    raise exception 'Journal entry not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Only draft entries can be posted' using errcode = 'check_violation';
  end if;
  v_number := app.next_document_number(v_entry.company_id, 'journal', 'JE', v_entry.entry_date);
  perform set_config('app.finance_rpc', 'on', true);
  update public.journal_entries set status = 'posted', entry_number = v_number where id = p_entry_id;
  perform set_config('app.finance_rpc', '', true);
  return v_number;
end;
$$;

create function public.reverse_journal_entry(p_entry_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.journal_entries;
begin
  select * into v_entry from public.journal_entries where id = p_entry_id;
  if not found or not app.has_permission(v_entry.company_id, 'finance.manage') then
    raise exception 'Journal entry not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  if v_entry.source_type <> 'manual' then
    raise exception 'System entries are reversed through their source document' using errcode = 'check_violation';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then
    raise exception 'A reason is required' using errcode = 'check_violation';
  end if;
  return app.reverse_entry(p_entry_id, btrim(p_reason), 'reversal');
end;
$$;

-- ===========================================================================
-- Privileges and RLS
-- ===========================================================================
create trigger journal_entries_set_updated_at before update on public.journal_entries for each row execute function app.set_updated_at();
create trigger journal_entries_lock_company before update on public.journal_entries for each row execute function app.prevent_company_change();
create trigger journal_entries_audit after insert or update or delete on public.journal_entries for each row execute function app.audit_row_change();
create trigger journal_lines_audit after insert or update or delete on public.journal_lines for each row execute function app.audit_row_change();

revoke all on function app.assert_entry_balanced(uuid), app.journal_entry_balanced_at_commit(), app.journal_entries_guard(),
  app.journal_lines_guard(), app.post_system_entry(uuid, date, text, text, uuid, char, numeric, jsonb, uuid),
  app.reverse_entry(uuid, text, text, date)
from public, anon, authenticated;
revoke all on function public.post_journal_entry(uuid), public.reverse_journal_entry(uuid, text) from public, anon;
grant execute on function public.post_journal_entry(uuid), public.reverse_journal_entry(uuid, text) to authenticated;

alter table public.journal_entries enable row level security;
alter table public.journal_lines   enable row level security;
revoke all on public.journal_entries, public.journal_lines from anon, authenticated;

-- Manual drafts only: status/number/posting columns are never client-writable.
grant select, delete on public.journal_entries to authenticated;
grant insert (company_id, entry_date, description, currency, exchange_rate) on public.journal_entries to authenticated;
grant update (entry_date, description, currency, exchange_rate) on public.journal_entries to authenticated;
create policy journal_entries_select on public.journal_entries for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy journal_entries_insert on public.journal_entries for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
create policy journal_entries_update on public.journal_entries for update to authenticated
  using (app.has_permission(company_id, 'finance.manage')) with check (app.has_permission(company_id, 'finance.manage'));
create policy journal_entries_delete on public.journal_entries for delete to authenticated
  using (status = 'draft' and app.has_permission(company_id, 'finance.manage'));

grant select, delete on public.journal_lines to authenticated;
grant insert (company_id, entry_id, account_id, debit, credit, description, client_id, supplier_id, shipment_id) on public.journal_lines to authenticated;
grant update (account_id, debit, credit, description, client_id, supplier_id, shipment_id) on public.journal_lines to authenticated;
create policy journal_lines_select on public.journal_lines for select to authenticated using (app.has_permission(company_id, 'finance.view'));
create policy journal_lines_insert on public.journal_lines for insert to authenticated with check (app.has_permission(company_id, 'finance.manage'));
create policy journal_lines_update on public.journal_lines for update to authenticated
  using (app.has_permission(company_id, 'finance.manage')) with check (app.has_permission(company_id, 'finance.manage'));
create policy journal_lines_delete on public.journal_lines for delete to authenticated using (app.has_permission(company_id, 'finance.manage'));
