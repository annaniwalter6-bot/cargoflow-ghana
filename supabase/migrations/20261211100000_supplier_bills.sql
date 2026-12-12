-- Supplier bills and payments (owner request 2026-12-10).
--
-- A "bill" is an expense recorded as owed to a supplier (paid_from_account_id
-- null → accounts payable, Phase 3). Supplier payments already post Dr payables
-- / Cr cash. This migration adds:
--   * an idempotency key on supplier payments (double-submit safe);
--   * supplier_balances(): what each supplier is owed, from the ledger;
--   * supplier_open_bills(): each bill with the part still unpaid.
-- Payments are not matched to individual bills: like a supplier statement,
-- the balance owed is applied to the newest bills, so the oldest bills count
-- as paid first. Amounts are in GHS (base) at each document's recorded rate.
-- Finance roles only (finance.view).

-- ---------------------------------------------------------------------------
-- 1. Idempotent supplier payments
-- ---------------------------------------------------------------------------
alter table public.supplier_payments add column submission_id uuid;
create unique index supplier_payments_submission_uidx on public.supplier_payments (company_id, submission_id)
  where submission_id is not null;
comment on column public.supplier_payments.submission_id is
  'Set by the payment form; a repeated submission of the same form is refused instead of paying twice.';
grant insert (submission_id) on public.supplier_payments to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Bills with their unpaid part (newest bills carry the balance)
-- ---------------------------------------------------------------------------
create function public.supplier_open_bills(p_company_id uuid, p_supplier_id uuid default null)
returns table (
  supplier_id uuid, expense_id uuid, expense_number text, incurred_on date, due_on date,
  description text, reference text, currency text, amount numeric, amount_base numeric,
  unpaid_base numeric, shipment_id uuid, shipment_reference text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.has_permission(p_company_id, 'finance.view') then
    raise exception 'You do not have permission to view supplier balances' using errcode = 'insufficient_privilege';
  end if;
  return query
  with owed as (
    select l.supplier_id, sum(l.credit - l.debit) as owed_base
    from public.journal_lines l
    join public.journal_entries je on je.id = l.entry_id and je.status = 'posted'
    where l.company_id = p_company_id
      and l.account_id = app.system_account(p_company_id, 'accounts_payable')
      and l.supplier_id is not null
      and (p_supplier_id is null or l.supplier_id = p_supplier_id)
    group by l.supplier_id
  ),
  bills as (
    select e.supplier_id, e.id, e.expense_number, e.incurred_on,
           e.incurred_on + coalesce(s.payment_terms_days, 0) as due_on,
           e.description, e.reference, e.currency::text as currency, e.amount,
           app.to_base(e.amount, coalesce(e.exchange_rate, 1)) as base,
           e.shipment_id, sh.reference as shipment_reference, e.created_at
    from public.expenses e
    join public.suppliers s on s.id = e.supplier_id
    left join public.shipments sh on sh.id = e.shipment_id
    where e.company_id = p_company_id
      and e.paid_from_account_id is null
      and e.status = 'recorded'
      and (p_supplier_id is null or e.supplier_id = p_supplier_id)
  ),
  ranked as (
    select b.*,
           coalesce(sum(b.base) over (partition by b.supplier_id order by b.incurred_on desc, b.created_at desc
                                      rows between unbounded preceding and 1 preceding), 0) as newer_base
    from bills b
  )
  select r.supplier_id, r.id, r.expense_number, r.incurred_on, r.due_on, r.description, r.reference,
         r.currency, r.amount, r.base,
         greatest(0, least(r.base, coalesce(o.owed_base, 0) - r.newer_base))::numeric(18, 2),
         r.shipment_id, r.shipment_reference
  from ranked r
  left join owed o on o.supplier_id = r.supplier_id
  order by r.incurred_on desc, r.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. One line per supplier: owed, overdue, oldest unpaid due date, last payment
-- ---------------------------------------------------------------------------
create function public.supplier_balances(p_company_id uuid)
returns table (
  supplier_id uuid, name text, supplier_type text, phone text, email text, payment_terms_days smallint,
  is_active boolean, owed_base numeric, overdue_base numeric, unpaid_bills integer,
  oldest_unpaid_due date, last_payment_on date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := app.today_gh();
begin
  if not app.has_permission(p_company_id, 'finance.view') then
    raise exception 'You do not have permission to view supplier balances' using errcode = 'insufficient_privilege';
  end if;
  return query
  with owed as (
    select l.supplier_id, sum(l.credit - l.debit) as owed_base
    from public.journal_lines l
    join public.journal_entries je on je.id = l.entry_id and je.status = 'posted'
    where l.company_id = p_company_id
      and l.account_id = app.system_account(p_company_id, 'accounts_payable')
      and l.supplier_id is not null
    group by l.supplier_id
  ),
  open_bills as (
    select b.supplier_id,
           sum(b.unpaid_base) filter (where b.due_on < v_today) as overdue,
           count(*) filter (where b.unpaid_base > 0) as unpaid,
           min(b.due_on) filter (where b.unpaid_base > 0) as oldest_due
    from public.supplier_open_bills(p_company_id) b
    group by b.supplier_id
  ),
  last_paid as (
    select p.supplier_id, max(p.paid_on) as last_on
    from public.supplier_payments p
    where p.company_id = p_company_id and p.status = 'recorded'
    group by p.supplier_id
  )
  select s.id, s.name, s.supplier_type, s.phone, s.email, s.payment_terms_days, s.is_active,
         coalesce(o.owed_base, 0)::numeric(18, 2),
         coalesce(ob.overdue, 0)::numeric(18, 2),
         coalesce(ob.unpaid, 0)::integer,
         ob.oldest_due,
         lp.last_on
  from public.suppliers s
  left join owed o on o.supplier_id = s.id
  left join open_bills ob on ob.supplier_id = s.id
  left join last_paid lp on lp.supplier_id = s.id
  where s.company_id = p_company_id
  order by coalesce(o.owed_base, 0) desc, s.name;
end;
$$;

revoke all on function public.supplier_open_bills(uuid, uuid), public.supplier_balances(uuid) from public, anon;
grant execute on function public.supplier_open_bills(uuid, uuid), public.supplier_balances(uuid) to authenticated;
