-- Phase 4 Task 6 tests: finance_dashboard() aggregates stored records only:
-- invoiced, received, receivables, overdue, ageing, expenses by kind, shipment
-- profitability, recent transactions, period filtering and access control.
-- Rolled-back transaction; fixtures mirror 040_finance / 050_payments.
begin;

create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------------------------------------------------------------------------
-- Helpers (rolled back with the transaction)
-- ---------------------------------------------------------------------------
create schema tests;
grant usage on schema tests to authenticated, anon;

create procedure tests.act_as(p_user uuid)
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('role', 'authenticated', true);
end $$;

create procedure tests.clear_claims()
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
end $$;
grant execute on procedure tests.act_as(uuid) to authenticated;

create function tests.affected(p_sql text) returns int
language plpgsql as $$
declare v int;
begin
  execute p_sql;
  get diagnostics v = row_count;
  return v;
end $$;
grant execute on function tests.affected(text) to authenticated;

-- Named ids for rows whose ids are generated (clients cannot choose ids).
create table tests.ids (k text primary key, id uuid not null);
grant select, insert on tests.ids to authenticated;
create function tests.id(p_key text) returns uuid language sql stable as $$ select id from tests.ids where k = p_key $$;
grant execute on function tests.id(text) to authenticated;

-- Ledger helpers read as postgres (bypass RLS) for assertions.
create function tests.acct(p_key text) returns uuid language sql stable security definer as $$
  select id from public.ledger_accounts where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and system_key = p_key $$;
create function tests.acct_code(p_code text) returns uuid language sql stable security definer as $$
  select id from public.ledger_accounts where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and code = p_code $$;
create function tests.tax(p_code text) returns uuid language sql stable security definer as $$
  select id from public.tax_codes where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and code = p_code $$;
grant execute on function tests.acct(text), tests.acct_code(text), tests.tax(text) to authenticated;

-- Net (debit - credit) on a system account, optionally for one client, across posted entries.
create function tests.balance(p_key text, p_client uuid default null) returns numeric language sql stable security definer as $$
  select coalesce(sum(l.debit - l.credit), 0)
  from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
  where e.status = 'posted' and l.account_id = tests.acct(p_key) and (p_client is null or l.client_id = p_client) $$;

-- Every posted entry in company A3 balances.
create function tests.unbalanced_entries() returns bigint language sql stable security definer as $$
  select count(*) from (
    select e.id from public.journal_entries e left join public.journal_lines l on l.entry_id = e.id
    where e.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and e.status = 'posted'
    group by e.id having coalesce(sum(l.debit), 0) <> coalesce(sum(l.credit), 0) or count(l.id) < 2) x $$;

-- Rows of company A3 visible to the current user across all finance tables.
create function tests.visible_finance_rows() returns bigint language sql stable as $$
  select (select count(*) from public.invoices where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.invoice_items where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.client_payments where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.payment_allocations where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.expenses where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.supplier_payments where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.suppliers where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.journal_entries where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.journal_lines where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.ledger_accounts where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.expense_categories where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.exchange_rates where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.client_credit_terms where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
       + (select count(*) from public.audit_logs where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and is_financial) $$;
grant execute on all functions in schema tests to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). Company A3: one user per role + portal user + a
-- test-only auditor role (audit.view, no finance); Company B3: admin.
--   ...01 super_admin  ...02 managing_director  ...03 accountant  ...04 operations_manager
--   ...05 export_officer  ...06 import_officer  ...07 documentation_officer
--   ...08 operations_staff  ...09 portal (client A1)  ...10 test auditor
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
select v.id::uuid, v.email, 'authenticated', 'authenticated' from (values
  ('a3000000-0000-0000-0000-000000000001', 'sa@a3.test'),
  ('a3000000-0000-0000-0000-000000000002', 'md@a3.test'),
  ('a3000000-0000-0000-0000-000000000003', 'acc@a3.test'),
  ('a3000000-0000-0000-0000-000000000004', 'om@a3.test'),
  ('a3000000-0000-0000-0000-000000000005', 'exp@a3.test'),
  ('a3000000-0000-0000-0000-000000000006', 'imp@a3.test'),
  ('a3000000-0000-0000-0000-000000000007', 'doc@a3.test'),
  ('a3000000-0000-0000-0000-000000000008', 'ops@a3.test'),
  ('a3000000-0000-0000-0000-000000000009', 'portal@a3.test'),
  ('a3000000-0000-0000-0000-000000000010', 'auditor@a3.test'),
  ('b3000000-0000-0000-0000-000000000001', 'sa@b3.test')
) as v(id, email);

insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'Company A3'),
  ('b0b0b0b0-0000-0000-0000-0000000000b3', 'Company B3');

insert into public.roles (key, name, description) values ('test_auditor', 'Test auditor', 'audit.view without finance');
insert into public.role_permissions (role_id, permission_key)
select id, p from public.roles, unnest(array['company.view', 'audit.view']) p where key = 'test_auditor';

insert into public.company_members (company_id, user_id, role_id)
select v.company_id::uuid, v.user_id::uuid, r.id
from (values
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000002', 'managing_director'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000004', 'operations_manager'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000005', 'export_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000006', 'import_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000007', 'documentation_officer'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000008', 'operations_staff'),
  ('a0a0a0a0-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000010', 'test_auditor'),
  ('b0b0b0b0-0000-0000-0000-0000000000b3', 'b3000000-0000-0000-0000-000000000001', 'super_admin')
) as v(company_id, user_id, role_key)
join public.roles r on r.key = v.role_key;

insert into public.clients (id, company_id, name, status, client_kind) values
  ('c4000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a3', 'Importer A1', 'active', 'company'),
  ('c4000000-0000-0000-0000-0000000000a2', 'a0a0a0a0-0000-0000-0000-0000000000a3', 'Exporter A2', 'active', 'company'),
  ('c4000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b3', 'Trader B1', 'active', 'company');

insert into public.client_portal_users (company_id, client_id, user_id)
values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'a3000000-0000-0000-0000-000000000009');

-- Phase 2 credit terms are reused for invoice due dates.
insert into public.client_credit_terms (client_id, company_id, payment_terms_days)
values ('c4000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a3', 30);

insert into public.shipping_lines (id, company_id, name, scac_code) values
  ('e2000000-0000-0000-0000-0000000000a1', 'a0a0a0a0-0000-0000-0000-0000000000a3', 'Maersk', 'MAEU'),
  ('e2000000-0000-0000-0000-0000000000b1', 'b0b0b0b0-0000-0000-0000-0000000000b3', 'MSC', 'MSCU');

--   S1 import for A1, S2 export for A2
insert into public.shipments (id, company_id, client_id, direction, load_type, commodity) values
  ('d3000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'import', 'fcl', 'Frozen fish'),
  ('d3000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a2', 'export', 'fcl', 'Cocoa beans');

-- ===========================================================================

-- Issues a no-tax GHS/USD invoice for a client (accountant drafts, super admin approves and issues).
create procedure tests.issued_invoice(p_key text, p_client uuid, p_amount numeric, p_currency text default 'GHS', p_rate numeric default null)
language plpgsql as $$
declare v uuid;
begin
  call tests.act_as('a3000000-0000-0000-0000-000000000003');
  insert into public.invoices (company_id, client_id, currency) values ('a0a0a0a0-0000-0000-0000-0000000000a3', p_client, p_currency) returning id into v;
  insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price)
  values ('a0a0a0a0-0000-0000-0000-0000000000a3', v, 'service', 'Fee', 1, p_amount);
  perform public.submit_invoice(v);
  insert into tests.ids values (p_key, v);
  call tests.act_as('a3000000-0000-0000-0000-000000000001');
  perform public.approve_invoice(v);
  perform public.issue_invoice(v, '2026-12-08', p_rate);
  call tests.act_as('a3000000-0000-0000-0000-000000000003');
end $$;
grant execute on procedure tests.issued_invoice(text, uuid, numeric, text, numeric) to authenticated;

create function tests.pay(p_submission uuid, p_client uuid, p_amount numeric, p_allocations jsonb,
                          p_currency text default 'GHS', p_account text default 'bank_ghs', p_rate numeric default null)
returns uuid language sql as $$
  select public.record_client_payment('a0a0a0a0-0000-0000-0000-0000000000a3', p_client, '2026-12-09', p_amount, p_currency,
    'bank_transfer', tests.acct(p_account), p_submission, p_rate, 'TRX-1', null, p_allocations) $$;
grant execute on function tests.pay(uuid, uuid, numeric, jsonb, text, text, numeric) to authenticated;

create function tests.inv(p_key text, out status text, out amount_paid numeric, out balance_due numeric)
language sql security definer as $$ select status, amount_paid, balance_due from public.invoices where id = tests.id(p_key) $$;
grant execute on function tests.inv(text) to authenticated;

-- Issued invoice linked to the import shipment (drafted with the link, as the UI does).
create procedure tests.issued_on_shipment(p_key text, p_amount numeric, p_currency text default 'GHS', p_rate numeric default null)
language plpgsql as $$
declare v uuid;
begin
  call tests.act_as('a3000000-0000-0000-0000-000000000003');
  insert into public.invoices (company_id, client_id, currency, shipment_id)
  values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', p_currency, 'd3000000-0000-0000-0000-000000000001') returning id into v;
  insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price)
  values ('a0a0a0a0-0000-0000-0000-0000000000a3', v, 'service', 'Fee', 1, p_amount);
  perform public.submit_invoice(v);
  insert into tests.ids values (p_key, v);
  call tests.act_as('a3000000-0000-0000-0000-000000000001');
  perform public.approve_invoice(v);
  perform public.issue_invoice(v, '2026-12-08', p_rate);
  call tests.act_as('a3000000-0000-0000-0000-000000000003');
end $$;
grant execute on procedure tests.issued_on_shipment(text, numeric, text, numeric) to authenticated;

create function tests.dash(p_from date default '2026-12-01', p_to date default '2026-12-31') returns jsonb language sql as $$
  select public.finance_dashboard('a0a0a0a0-0000-0000-0000-0000000000a3', p_from, p_to) $$;
grant execute on function tests.dash(date, date) to authenticated;

-- GHS 100 and USD 100 at 15.00 (= GHS 1,500) on the import shipment; GHS 200 for another client without a shipment.
call tests.issued_on_shipment('I1', 100);
call tests.issued_on_shipment('IU', 100, 'USD', 15);
call tests.issued_invoice('I3', 'c4000000-0000-0000-0000-0000000000a2', 200);
-- A draft never counts.
with x as (insert into public.invoices (company_id, client_id, currency) values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'GHS') returning id)
insert into tests.ids select 'DRAFT', id from x;
insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price)
values ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('DRAFT'), 'service', 'Fee', 1, 999);

-- Payment of 40 on I1 (received in the period), one reversed payment (ignored).
select tests.pay('33333333-0000-4000-8000-000000000001', 'c4000000-0000-0000-0000-0000000000a1', 40,
  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I1'), 'amount', 40)));
insert into tests.ids select 'REV', tests.pay('33333333-0000-4000-8000-000000000002', 'c4000000-0000-0000-0000-0000000000a2', 25, '[]'::jsonb);
select public.reverse_client_payment(tests.id('REV'), 'Test');

-- Expenses: operating 70, shipment cost 30, disbursement 50 (recoverable).
insert into public.expenses (company_id, category_id, description, amount, incurred_on, paid_from_account_id)
select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, 'Office rent', 70, '2026-12-08', tests.acct('cash')
from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and c.name = 'Rent and utilities';
insert into public.expenses (company_id, category_id, shipment_id, description, amount, incurred_on, paid_from_account_id)
select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, 'd3000000-0000-0000-0000-000000000001', 'Terminal handling', 30, '2026-12-08', tests.acct('cash')
from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and c.name = 'Port and terminal charges';
insert into public.expenses (company_id, category_id, shipment_id, client_id, is_disbursement, description, amount, incurred_on, paid_from_account_id)
select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, 'd3000000-0000-0000-0000-000000000001', 'c4000000-0000-0000-0000-0000000000a1', true, 'Duty paid for client', 50, '2026-12-08', tests.acct('cash')
from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and c.is_disbursement_default limit 1;

-- ===========================================================================
-- 1. Figures (accountant)
-- ===========================================================================
select is((tests.dash() -> 'invoiced' ->> 'count')::int, 3, 'issued invoices in the period are counted; drafts are not');
select is((tests.dash() -> 'invoiced' ->> 'total_base')::numeric, 1800.00, 'invoiced total in GHS at each invoice''s stored rate (100 + 1,500 + 200)');
select is((tests.dash() -> 'invoiced' ->> 'services_base')::numeric, 1800.00, 'forwarding (service) revenue excludes tax and disbursements');
select is(jsonb_array_length(tests.dash() -> 'invoiced' -> 'by_currency'), 2, 'invoiced broken down by currency');
select is((tests.dash() -> 'received' ->> 'total_base')::numeric, 40.00, 'payments received exclude reversed payments');
select is((tests.dash() -> 'receivables' ->> 'total_base')::numeric, 1760.00, 'receivables = stored balances (60 + 1,500 + 200)');
select is((tests.dash() -> 'receivables' ->> 'count')::int, 3, 'three open invoices');
select is((tests.dash() -> 'expenses' ->> 'operating_base')::numeric, 70.00, 'operating expenses');
select is((tests.dash() -> 'expenses' ->> 'shipment_base')::numeric, 30.00, 'shipment-related expenses');
select is((tests.dash() -> 'expenses' ->> 'disbursement_base')::numeric, 50.00, 'recoverable disbursements kept separate');
select results_eq(
  $$select (x ->> 'revenue_base')::numeric, (x ->> 'cost_base')::numeric, (x ->> 'disbursement_base')::numeric
    from jsonb_array_elements(tests.dash() -> 'shipments') x where x ->> 'id' = 'd3000000-0000-0000-0000-000000000001'$$,
  $$values (1600.00::numeric, 30.00::numeric, 50.00::numeric)$$,
  'shipment profitability: service revenue vs shipment costs; disbursements are not costs');
select ok(jsonb_array_length(tests.dash() -> 'recent') between 1 and 12, 'recent transactions are listed');
select ok(exists (select 1 from jsonb_array_elements(tests.dash() -> 'recent') x where x ->> 'kind' = 'payment' and x ->> 'status' = 'reversed'),
          'recent transactions include reversals, labelled');

-- Overdue and ageing are as of today (the fixture invoices are due after issue on 2026-12-08 + credit terms).
select is((tests.dash() -> 'overdue' ->> 'count')::int,
          (select count(*)::int from public.invoices where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and status in ('issued', 'partially_paid') and due_date < app.today_gh()),
          'overdue count matches the stored due dates');
select is(((tests.dash() -> 'receivables' -> 'ageing' ->> 'current')::numeric + (tests.dash() -> 'receivables' -> 'ageing' ->> 'd1_30')::numeric
          + (tests.dash() -> 'receivables' -> 'ageing' ->> 'd31_60')::numeric + (tests.dash() -> 'receivables' -> 'ageing' ->> 'd61_90')::numeric
          + (tests.dash() -> 'receivables' -> 'ageing' ->> 'd90_plus')::numeric), 1760.00, 'ageing buckets add up to receivables');

-- ===========================================================================
-- 2. Period filtering
-- ===========================================================================
select is((tests.dash('2026-11-01', '2026-11-30') -> 'invoiced' ->> 'count')::int, 0, 'nothing invoiced in another period');
select is((tests.dash('2026-11-01', '2026-11-30') -> 'expenses' ->> 'operating_base')::numeric, 0.00, 'no expenses in another period');
select is((tests.dash('2026-11-01', '2026-11-30') -> 'receivables' ->> 'total_base')::numeric, 1760.00, 'receivables are a point-in-time figure');
select throws_ok($$select tests.dash('2026-12-31', '2026-12-01')$$, '22023', null, 'an inverted period is refused');

-- ===========================================================================
-- 3. Access control
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000008');
select throws_ok($$select tests.dash()$$, '42501', null, 'operations staff cannot read the financial dashboard');
call tests.act_as('a3000000-0000-0000-0000-000000000009');
select throws_ok($$select tests.dash()$$, '42501', null, 'portal users cannot read the financial dashboard');
call tests.act_as('a3000000-0000-0000-0000-000000000001');
select lives_ok($$select tests.dash()$$, 'super admin can');
select throws_ok($$select public.finance_dashboard('b0b0b0b0-0000-0000-0000-0000000000b3', '2026-12-01', '2026-12-31')$$, '42501', null,
                 'nobody can read another company''s figures');

select * from finish();
rollback;
