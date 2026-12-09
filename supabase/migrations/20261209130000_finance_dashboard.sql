-- Phase 4, Task 6: financial dashboard figures.
--
-- One read-only function that aggregates the stored finance records for a
-- period. It adds no business rules: every amount is a stored value (invoice
-- totals and balances maintained by the invoice/payment triggers, payment and
-- expense amounts), and base-currency (GHS) equivalents use each document's
-- own stored exchange rate through the existing app.to_base().
--
-- SECURITY DEFINER with an explicit finance.view check (the same permission
-- the finance tables' RLS requires); every query is scoped to p_company_id.
-- Clients and operational staff are refused.

create function public.finance_dashboard(p_company_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := app.today_gh();
  v_result jsonb;
begin
  if not app.has_permission(p_company_id, 'finance.view') then
    raise exception 'Not permitted' using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Invalid period' using errcode = 'invalid_parameter_value';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'Period too long (max 10 years)' using errcode = 'invalid_parameter_value';
  end if;

  with
  issued as (
    select i.* from public.invoices i
    where i.company_id = p_company_id and i.invoice_number is not null and i.status <> 'voided'
  ),
  period_invoices as (select * from issued where issue_date between p_from and p_to),
  open_invoices as (select * from issued where status in ('issued', 'partially_paid') and balance_due > 0),
  period_payments as (
    select p.* from public.client_payments p
    where p.company_id = p_company_id and p.status = 'recorded' and p.received_on between p_from and p_to
  ),
  live_expenses as (
    select e.*,
           case when e.is_disbursement then 'disbursement'
                when e.shipment_id is not null then 'shipment'
                else 'operating' end as kind
    from public.expenses e
    where e.company_id = p_company_id and e.status = 'recorded'
  ),
  period_expenses as (select * from live_expenses where incurred_on between p_from and p_to),
  active_shipments as (
    select shipment_id from period_invoices where shipment_id is not null
    union
    select shipment_id from period_expenses where shipment_id is not null
  )
  select jsonb_build_object(
    'as_of', v_today,
    'from', p_from,
    'to', p_to,
    'invoiced', jsonb_build_object(
      'count', (select count(*) from period_invoices),
      'total_base', (select coalesce(sum(app.to_base(total, exchange_rate)), 0) from period_invoices),
      'services_base', (select coalesce(sum(app.to_base(subtotal_services, exchange_rate)), 0) from period_invoices),
      'disbursements_base', (select coalesce(sum(app.to_base(subtotal_disbursements, exchange_rate)), 0) from period_invoices),
      'tax_base', (select coalesce(sum(app.to_base(tax_total, exchange_rate)), 0) from period_invoices),
      'by_currency', (select coalesce(jsonb_agg(x order by x.currency), '[]'::jsonb) from (
        select currency::text, count(*) as count, sum(total) as total, sum(subtotal_services) as services
        from period_invoices group by currency) x)
    ),
    'received', jsonb_build_object(
      'count', (select count(*) from period_payments),
      'total_base', (select coalesce(sum(app.to_base(amount, exchange_rate)), 0) from period_payments),
      'by_currency', (select coalesce(jsonb_agg(x order by x.currency), '[]'::jsonb) from (
        select currency::text, count(*) as count, sum(amount) as total from period_payments group by currency) x),
      'by_method', (select coalesce(jsonb_agg(x order by x.total_base desc), '[]'::jsonb) from (
        select method, count(*) as count, sum(app.to_base(amount, exchange_rate)) as total_base from period_payments group by method) x)
    ),
    'receivables', jsonb_build_object(
      'count', (select count(*) from open_invoices),
      'total_base', (select coalesce(sum(app.to_base(balance_due, exchange_rate)), 0) from open_invoices),
      'by_currency', (select coalesce(jsonb_agg(x order by x.currency), '[]'::jsonb) from (
        select currency::text, count(*) as count, sum(balance_due) as total from open_invoices group by currency) x),
      'ageing', (select jsonb_build_object(
          'current', coalesce(sum(app.to_base(balance_due, exchange_rate)) filter (where due_date is null or due_date >= v_today), 0),
          'd1_30', coalesce(sum(app.to_base(balance_due, exchange_rate)) filter (where v_today - due_date between 1 and 30), 0),
          'd31_60', coalesce(sum(app.to_base(balance_due, exchange_rate)) filter (where v_today - due_date between 31 and 60), 0),
          'd61_90', coalesce(sum(app.to_base(balance_due, exchange_rate)) filter (where v_today - due_date between 61 and 90), 0),
          'd90_plus', coalesce(sum(app.to_base(balance_due, exchange_rate)) filter (where v_today - due_date > 90), 0))
        from open_invoices)
    ),
    'overdue', jsonb_build_object(
      'count', (select count(*) from open_invoices where due_date < v_today),
      'total_base', (select coalesce(sum(app.to_base(balance_due, exchange_rate)), 0) from open_invoices where due_date < v_today),
      'items', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select o.id, o.invoice_number, c.name as client_name, o.currency::text, o.balance_due, o.due_date, v_today - o.due_date as days_overdue
        from open_invoices o join public.clients c on c.id = o.client_id
        where o.due_date < v_today order by o.due_date, o.invoice_number limit 10) x)
    ),
    'expenses', jsonb_build_object(
      'operating_base', (select coalesce(sum(app.to_base(amount, exchange_rate)), 0) from period_expenses where kind = 'operating'),
      'operating_count', (select count(*) from period_expenses where kind = 'operating'),
      'shipment_base', (select coalesce(sum(app.to_base(amount, exchange_rate)), 0) from period_expenses where kind = 'shipment'),
      'shipment_count', (select count(*) from period_expenses where kind = 'shipment'),
      'disbursement_base', (select coalesce(sum(app.to_base(amount, exchange_rate)), 0) from period_expenses where kind = 'disbursement'),
      'disbursement_count', (select count(*) from period_expenses where kind = 'disbursement'),
      'by_category', (select coalesce(jsonb_agg(x order by x.total_base desc), '[]'::jsonb) from (
        select ec.name as category, e.kind, count(*) as count, sum(app.to_base(e.amount, e.exchange_rate)) as total_base
        from period_expenses e join public.expense_categories ec on ec.id = e.category_id
        group by ec.name, e.kind) x)
    ),
    -- Per shipment with activity in the period: all-time service revenue (issued, not voided invoices)
    -- less all-time shipment costs (recorded, non-disbursement expenses), in GHS at stored rates.
    'shipments', (select coalesce(jsonb_agg(x order by x.revenue_base desc, x.reference), '[]'::jsonb) from (
        select s.id, s.reference, s.direction, c.name as client_name,
               coalesce((select sum(app.to_base(i.subtotal_services, i.exchange_rate)) from issued i where i.shipment_id = s.id), 0) as revenue_base,
               coalesce((select sum(app.to_base(e.amount, e.exchange_rate)) from live_expenses e where e.shipment_id = s.id and e.kind = 'shipment'), 0) as cost_base,
               coalesce((select sum(app.to_base(e.amount, e.exchange_rate)) from live_expenses e where e.shipment_id = s.id and e.kind = 'disbursement'), 0) as disbursement_base,
               (select count(*) from issued i where i.shipment_id = s.id) as invoice_count
        from public.shipments s
        join public.clients c on c.id = s.client_id
        where s.company_id = p_company_id and s.id in (select shipment_id from active_shipments)
        order by 5 desc
        limit 25) x),
    'recent', (select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
        select * from (
          select 'invoice'::text as kind, i.id, i.invoice_number as number, c.name as party, i.currency::text as currency,
                 i.total as amount, i.status, coalesce(i.issued_at, i.updated_at) as at
          from issued i join public.clients c on c.id = i.client_id
          union all
          select 'payment', p.id, p.receipt_number, c.name, p.currency::text, p.amount, p.status, p.created_at
          from public.client_payments p join public.clients c on c.id = p.client_id
          where p.company_id = p_company_id
          union all
          select 'expense', e.id, e.expense_number, left(e.description, 80), e.currency::text, e.amount, e.status, e.created_at
          from public.expenses e where e.company_id = p_company_id
          union all
          select 'supplier_payment', sp.id, sp.payment_number, s.name, sp.currency::text, sp.amount, sp.status, sp.created_at
          from public.supplier_payments sp join public.suppliers s on s.id = sp.supplier_id
          where sp.company_id = p_company_id
        ) u order by at desc limit 12) x)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.finance_dashboard(uuid, date, date) from public, anon;
grant execute on function public.finance_dashboard(uuid, date, date) to authenticated;
