-- Phase 4 Task 3 tests: recording client payments from the UI (record_client_payment,
-- allocate_client_payment): full / partial / multi-invoice allocation, idempotency,
-- atomicity, the allocation-total guard, currency, permissions and reversal.
-- Rolled-back transaction; fixtures mirror 040_finance.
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

call tests.issued_invoice('I1', 'c4000000-0000-0000-0000-0000000000a1', 100);
call tests.issued_invoice('I2', 'c4000000-0000-0000-0000-0000000000a1', 300);
call tests.issued_invoice('I3', 'c4000000-0000-0000-0000-0000000000a1', 200);
call tests.issued_invoice('I4', 'c4000000-0000-0000-0000-0000000000a1', 50);
call tests.issued_invoice('IB', 'c4000000-0000-0000-0000-0000000000a2', 70);

-- ===========================================================================
-- 1. Full payment, idempotency
-- ===========================================================================
select lives_ok($$insert into tests.ids select 'P1', tests.pay('11111111-0000-4000-8000-000000000001', 'c4000000-0000-0000-0000-0000000000a1', 100,
                  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I1'), 'amount', 100)))$$, 'full payment recorded with its allocation');
select results_eq($$select status, amount_paid, balance_due from tests.inv('I1')$$, $$values ('paid'::text, 100.00::numeric, 0.00::numeric)$$, 'full payment marks the invoice paid');
select ok((select receipt_number from public.client_payments where id = tests.id('P1')) ~ '^RCT-2026-\d{6}$', 'the database assigns the receipt number');
select is(tests.pay('11111111-0000-4000-8000-000000000001', 'c4000000-0000-0000-0000-0000000000a1', 100,
               jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I1'), 'amount', 100))),
          tests.id('P1'), 'replaying the same submission returns the existing payment');
select is((select count(*)::int from public.client_payments where submission_id = '11111111-0000-4000-8000-000000000001'), 1, 'and records nothing twice');
select is((select count(*)::int from public.payment_allocations where payment_id = tests.id('P1')), 1, 'nor allocates twice');

-- ===========================================================================
-- 2. Partial payment, later allocation of the remaining credit
-- ===========================================================================
select lives_ok($$insert into tests.ids select 'P2', tests.pay('11111111-0000-4000-8000-000000000002', 'c4000000-0000-0000-0000-0000000000a1', 250,
                  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 120)))$$, 'partial allocation recorded');
select results_eq($$select status, amount_paid, balance_due from tests.inv('I2')$$, $$values ('partially_paid'::text, 120.00::numeric, 180.00::numeric)$$, 'invoice is partially paid');
select lives_ok($$select public.allocate_client_payment(tests.id('P2'), jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 130)))$$,
                'remaining credit allocated later');
select results_eq($$select status, balance_due from tests.inv('I2')$$, $$values ('partially_paid'::text, 50.00::numeric)$$, 'balance reflects both allocations');
select throws_ok($$select public.allocate_client_payment(tests.id('P2'), jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 1)))$$,
                 '23514', null, 'a fully allocated payment cannot be allocated again');

-- ===========================================================================
-- 3. Several invoices in one payment; atomicity and guards
-- ===========================================================================
select lives_ok($$insert into tests.ids select 'P3', tests.pay('11111111-0000-4000-8000-000000000003', 'c4000000-0000-0000-0000-0000000000a1', 250,
                  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I3'), 'amount', 200), jsonb_build_object('invoice_id', tests.id('I4'), 'amount', 50)))$$,
                'one payment settles two invoices');
select results_eq($$select status from tests.inv('I3') union all select status from tests.inv('I4')$$, $$values ('paid'::text), ('paid'::text)$$, 'both invoices paid');

select throws_ok($$select tests.pay('11111111-0000-4000-8000-000000000004', 'c4000000-0000-0000-0000-0000000000a1', 500,
                   jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 51)))$$,
                 '23514', null, 'an allocation above the invoice balance is refused');
select is((select count(*)::int from public.client_payments where submission_id = '11111111-0000-4000-8000-000000000004'), 0,
          'and the payment itself is not recorded (all or nothing)');
select throws_ok($$select tests.pay('11111111-0000-4000-8000-000000000005', 'c4000000-0000-0000-0000-0000000000a1', 40,
                   jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 25), jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 10)))$$,
                 '23514', null, 'the same invoice cannot appear twice in one request');
select throws_ok($$select tests.pay('11111111-0000-4000-8000-000000000006', 'c4000000-0000-0000-0000-0000000000a1', 10,
                   jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 20)))$$,
                 '23514', null, 'allocations cannot exceed the payment');
select throws_ok($$select tests.pay('11111111-0000-4000-8000-000000000007', 'c4000000-0000-0000-0000-0000000000a1', 70,
                   jsonb_build_array(jsonb_build_object('invoice_id', tests.id('IB'), 'amount', 70)))$$,
                 '23514', null, 'an invoice of another client cannot be paid');
select throws_ok($$select tests.pay('11111111-0000-4000-8000-000000000008', 'c4000000-0000-0000-0000-0000000000a1', 10,
                   jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 10)), 'USD', 'bank_usd', 15)$$,
                 '23514', null, 'currencies must match');

-- Multi-row direct inserts are now checked against the payment total too.
select lives_ok($$insert into tests.ids select 'P9', tests.pay('11111111-0000-4000-8000-000000000009', 'c4000000-0000-0000-0000-0000000000a1', 60, '[]'::jsonb)$$,
                'an unallocated payment is kept as client credit');
call tests.issued_invoice('I5', 'c4000000-0000-0000-0000-0000000000a1', 50);
call tests.issued_invoice('I6', 'c4000000-0000-0000-0000-0000000000a1', 50);
select throws_ok($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount) values
                   ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('P9'), tests.id('I5'), 40),
                   ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('P9'), tests.id('I6'), 40)$$,
                 '23514', 'Allocations exceed the payment amount', 'a multi-row insert cannot over-allocate a payment');

-- ===========================================================================
-- 4. USD payment against a USD invoice (rate resolved by the existing logic)
-- ===========================================================================
call tests.issued_invoice('IU', 'c4000000-0000-0000-0000-0000000000a1', 100, 'USD', 15);
select lives_ok($$insert into tests.ids select 'PU', tests.pay('11111111-0000-4000-8000-000000000010', 'c4000000-0000-0000-0000-0000000000a1', 100,
                  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('IU'), 'amount', 100)), 'USD', 'bank_usd', 15.5)$$, 'USD payment recorded');
select results_eq($$select currency::text, exchange_rate from public.client_payments where id = tests.id('PU')$$, $$values ('USD', 15.500000::numeric)$$, 'payment keeps its own rate');
select is((select status from tests.inv('IU')), 'paid', 'USD invoice paid');
select ok((select fx_journal_entry_id from public.payment_allocations where payment_id = tests.id('PU')) is not null, 'realised FX difference posted by the existing trigger');

-- ===========================================================================
-- 5. Permissions
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000008');
select throws_ok($$select tests.pay('11111111-0000-4000-8000-000000000011', 'c4000000-0000-0000-0000-0000000000a1', 10, '[]'::jsonb)$$,
                 '42501', null, 'operations staff cannot record payments');
select throws_ok($$select public.allocate_client_payment(tests.id('P9'), '[]'::jsonb)$$, '42501', null, 'nor allocate them');
call tests.act_as('a3000000-0000-0000-0000-000000000009');
select throws_ok($$select tests.pay('11111111-0000-4000-8000-000000000012', 'c4000000-0000-0000-0000-0000000000a1', 10, '[]'::jsonb)$$,
                 '42501', null, 'portal users cannot record payments');
call tests.act_as('a3000000-0000-0000-0000-000000000003');

-- ===========================================================================
-- 6. Reversal keeps the history and restores balances
-- ===========================================================================
select lives_ok($$select public.reverse_client_payment(tests.id('P2'), 'Bounced transfer')$$, 'payment reversed with a reason');
select results_eq($$select status, amount_paid, balance_due from tests.inv('I2')$$, $$values ('issued'::text, 0.00::numeric, 300.00::numeric)$$, 'invoice balance restored');
select results_eq($$select status, reversal_reason from public.client_payments where id = tests.id('P2')$$, $$values ('reversed'::text, 'Bounced transfer'::text)$$, 'the payment record is kept, marked reversed');
select is((select count(*)::int from public.payment_allocations where payment_id = tests.id('P2') and reversed_at is not null), 2, 'its allocations are kept, marked reversed');
select throws_ok($$select public.allocate_client_payment(tests.id('P2'), jsonb_build_array(jsonb_build_object('invoice_id', tests.id('I2'), 'amount', 1)))$$,
                 '23514', null, 'a reversed payment cannot be allocated');

select * from finish();
rollback;
