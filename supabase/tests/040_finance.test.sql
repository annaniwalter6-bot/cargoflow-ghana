-- Phase 3 tests: finance foundation — reference data, access control, invoices,
-- payments and allocations, FX, journals, expenses, suppliers, audit.
-- Rolled-back transaction. All document dates are explicit (2026) so numbers
-- are deterministic regardless of when CI runs.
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
-- 1. Structure: every finance table exists with RLS; money is never floating point
-- ===========================================================================
select ok(bool_and(c.relrowsecurity), 'RLS is enabled on every finance table')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('currencies', 'exchange_rates', 'document_sequences', 'ledger_accounts',
  'expense_categories', 'suppliers', 'journal_entries', 'journal_lines', 'invoices', 'invoice_items',
  'client_payments', 'payment_allocations', 'expenses', 'supplier_payments', 'tax_codes', 'tax_rates', 'invoice_item_taxes');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname in ('currencies', 'exchange_rates', 'document_sequences', 'ledger_accounts',
             'expense_categories', 'suppliers', 'journal_entries', 'journal_lines', 'invoices', 'invoice_items',
             'client_payments', 'payment_allocations', 'expenses', 'supplier_payments')), 14, 'all 14 finance tables exist');
select is((select count(*)::int from information_schema.columns
           where table_schema = 'public' and data_type in ('real', 'double precision', 'money')), 0,
          'no float or money-type columns anywhere in public (decimal numeric only)');
select is((select count(*)::int from information_schema.columns
           where table_schema = 'public'
             and table_name in ('invoices', 'invoice_items', 'client_payments', 'payment_allocations', 'expenses', 'supplier_payments', 'journal_lines')
             and column_name in ('amount', 'unit_price', 'total', 'debit', 'credit', 'amount_paid', 'balance_due', 'tax_amount')
             and (data_type <> 'numeric' or numeric_scale <> 2)), 0, 'all money columns are numeric(…, 2)');
select is((select count(*)::int from information_schema.table_privileges
           where table_schema = 'public' and grantee = 'anon'
             and table_name in ('invoices', 'client_payments', 'journal_entries', 'journal_lines', 'expenses', 'supplier_payments', 'exchange_rates')), 0,
          'anon has no privileges on finance tables');

-- ===========================================================================
-- 2. Reference data seeded per company
-- ===========================================================================
select results_eq($$select code::text from public.currencies order by code$$, $$values ('GHS'), ('USD')$$, 'GHS and USD currencies');
select is((select count(*)::int from public.ledger_accounts where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3'), 29,
          'a new company gets the 29-account default chart of accounts');
select is((select count(*)::int from public.ledger_accounts where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and system_key is not null), 19,
          '19 system accounts are present (incl. separate VAT, NHIL and GETFund payables)');
select is((select account_type from public.ledger_accounts where id = tests.acct('disbursements_recoverable')), 'asset',
          'recoverable client disbursements is an ASSET, not revenue');
select is((select count(*)::int from public.expense_categories where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3'), 11,
          '11 default expense categories');
select is((select count(*)::int from public.ledger_accounts where company_id = 'b0b0b0b0-0000-0000-0000-0000000000b3'), 29,
          'every company gets its own chart of accounts');
select throws_ok($$select app.system_account('a0a0a0a0-0000-0000-0000-0000000000a3', 'no_such_key')$$, '23514', null,
                 'a missing system account raises instead of posting to nothing');
select throws_ok($$update public.ledger_accounts set account_type = 'revenue' where id = tests.acct('cash')$$, '23514', null,
                 'system account types are fixed');
select throws_ok($$insert into public.role_permissions (role_id, permission_key)
                   select id, 'finance.view' from public.roles where key = 'operations_manager'$$, '23514', null,
                 'the database refuses to give a financial permission to an operational role');

-- ===========================================================================
-- 3. Exchange rates: historical, append-only, finance-only
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000003');  -- accountant
select lives_ok($$insert into public.exchange_rates (company_id, from_currency, to_currency, rate, effective_on, source)
                  values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'USD', 'GHS', 15.0, '2026-11-01', 'Bank of Ghana')$$,
                'accountant records a USD→GHS rate');
select lives_ok($$insert into public.exchange_rates (company_id, from_currency, to_currency, rate, effective_on, source)
                  values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'USD', 'GHS', 15.5, '2026-12-01', 'Bank of Ghana')$$,
                'a newer rate is added, not overwritten');
select is(app.rate_to_base('a0a0a0a0-0000-0000-0000-0000000000a3', 'USD', '2026-11-15'), 15.000000::numeric,
          'historical lookups use the rate effective on that date');
select is(app.rate_to_base('a0a0a0a0-0000-0000-0000-0000000000a3', 'USD', '2026-12-05'), 15.500000::numeric,
          'later dates use the newer rate');
select is(app.rate_to_base('a0a0a0a0-0000-0000-0000-0000000000a3', 'GHS', '2026-12-05'), 1::numeric, 'the base currency rate is 1');
select ok(app.rate_to_base('a0a0a0a0-0000-0000-0000-0000000000a3', 'USD', '2026-01-01') is null, 'no rate before the first recorded rate');
select throws_ok($$update public.exchange_rates set rate = 99 where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3'$$, '42501', null,
                 'rates cannot be edited by users');
select throws_ok($$delete from public.exchange_rates where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3'$$, '42501', null,
                 'rates cannot be deleted by users');
reset role; call tests.clear_claims();
select throws_ok($$update public.exchange_rates set rate = 99 where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3'$$, '42501', null,
                 'rates are append-only even for the table owner');

call tests.act_as('a3000000-0000-0000-0000-000000000004');  -- operations manager
select throws_ok($$insert into public.exchange_rates (company_id, from_currency, to_currency, rate, effective_on)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'USD', 'GHS', 1, '2026-12-01')$$, '42501', null,
                 'operational staff cannot record exchange rates');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 4. Invoices: drafting, line rules, separation of duties, issue, immutability
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000003');  -- accountant drafts T1 (GHS, A1, S1)
select lives_ok($$with i as (insert into public.invoices (company_id, client_id, shipment_id, currency, notes)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1',
                            'd3000000-0000-0000-0000-000000000001', 'GHS', 'T1') returning id)
                  insert into tests.ids select 'T1', id from i$$, 'accountant drafts an invoice linked to a client and shipment');
select is((select drafted_by from public.invoices where id = tests.id('T1')), 'a3000000-0000-0000-0000-000000000003'::uuid,
          'the drafter is recorded by the database');
select throws_ok($$insert into public.invoices (company_id, client_id, shipment_id, notes)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1',
                           'd3000000-0000-0000-0000-000000000002', 'wrong shipment')$$, '23514', null,
                 'an invoice cannot reference another client''s shipment');
select throws_ok($$insert into public.invoices (company_id, client_id, notes, status)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'x', 'issued')$$, '42501', null,
                 'status cannot be set directly');
select lives_ok($$insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price, tax_code_id)
                  values ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('T1'), 'service', 'Clearing and forwarding', 1, 1000, tests.tax('STD')),
                         ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('T1'), 'disbursement', 'Port charges paid for client', 1, 450, null)$$,
                'service (standard rated) and disbursement lines are added');
select throws_ok($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price, tax_code_id)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('T1'), 'disbursement', 'Taxed disbursement', 10, tests.tax('STD'))$$, '23514', null,
                 'disbursements carry no tax');
select results_eq($$select t.component, t.rate, t.amount from public.invoice_item_taxes t join public.invoice_items i on i.id = t.item_id
                    where i.invoice_id = tests.id('T1') order by t.component$$,
                  $$values ('getfund'::text, 2.500::numeric, 25.00::numeric), ('nhil'::text, 2.500::numeric, 25.00::numeric),
                           ('vat'::text, 15.000::numeric, 150.00::numeric)$$,
                  'standard-rated line is split into VAT 15%, NHIL 2.5% and GETFund 2.5% on the same base (Act 1151)');
select throws_ok(format($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price, account_id)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'disbursement', 'Disbursement as revenue', 10, %L)$$,
                   tests.id('T1'), tests.acct('revenue_forwarding')), '23514', null,
                 'a disbursement line can never be posted to a revenue account');
select throws_ok(format($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price, account_id)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'service', 'Service to an asset', 10, %L)$$,
                   tests.id('T1'), tests.acct('disbursements_recoverable')), '23514', null,
                 'a service line must post to a revenue account');
select results_eq($$select subtotal_services, subtotal_disbursements, tax_total, total, balance_due from public.invoices where id = tests.id('T1')$$,
                  $$values (1000.00::numeric, 450.00::numeric, 200.00::numeric, 1650.00::numeric, 1650.00::numeric)$$,
                  'totals are computed by the database; disbursements kept separate from services');
select throws_ok(format($$select public.approve_invoice(%L)$$, tests.id('T1')), '42501', null, 'an accountant cannot approve invoices');
select throws_ok(format($$select public.issue_invoice(%L)$$, tests.id('T1')), '42501', null, 'an accountant cannot issue invoices');
select lives_ok(format($$select public.submit_invoice(%L)$$, tests.id('T1')), 'accountant submits the invoice for approval');
select throws_ok(format($$update public.invoices set notes = 'changed' where id = %L$$, tests.id('T1')), '42501', null,
                 'a submitted invoice cannot be edited directly');
select throws_ok(format($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'service', 'Late line', 1)$$, tests.id('T1')), '42501', null,
                 'lines cannot be added once submitted');

-- T3: draft, submitted, sent back, then deleted.
select lives_ok($$with i as (insert into public.invoices (company_id, client_id, notes)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'T3') returning id)
                  insert into tests.ids select 'T3', id from i$$, 'second draft');
select throws_ok(format($$select public.submit_invoice(%L)$$, tests.id('T3')), '23514', null, 'an empty invoice cannot be submitted');
select lives_ok(format($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'service', 'Documentation fee', 200)$$, tests.id('T3')), 'line added');
select lives_ok(format($$select public.submit_invoice(%L)$$, tests.id('T3')), 'submitted');

call tests.act_as('a3000000-0000-0000-0000-000000000002');  -- MD
select throws_ok(format($$select public.reject_invoice(%L, '')$$, tests.id('T3')), '23514', null, 'sending back needs a reason');
select lives_ok(format($$select public.reject_invoice(%L, 'Wrong client contact')$$, tests.id('T3')), 'MD sends the invoice back');
select results_eq(format($$select status, rejection_reason from public.invoices where id = %L$$, tests.id('T3')),
                  $$values ('draft'::text, 'Wrong client contact'::text)$$, 'sent-back invoices return to draft with the reason');

call tests.act_as('a3000000-0000-0000-0000-000000000003');
select is(tests.affected(format($$delete from public.invoices where id = %L$$, tests.id('T3'))), 1, 'draft invoices can be deleted');

-- T2: drafted by the Super Admin, who therefore cannot approve or issue it.
call tests.act_as('a3000000-0000-0000-0000-000000000001');
select lives_ok($$with i as (insert into public.invoices (company_id, client_id, notes)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'T2') returning id)
                  insert into tests.ids select 'T2', id from i$$, 'super admin drafts an invoice');
select lives_ok(format($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'service', 'Haulage', 2000)$$, tests.id('T2')), 'line added');
select lives_ok(format($$select public.submit_invoice(%L)$$, tests.id('T2')), 'submitted');
select throws_ok(format($$select public.approve_invoice(%L)$$, tests.id('T2')), '42501', null,
                 'separation of duties: the drafter cannot approve their own invoice');

call tests.act_as('a3000000-0000-0000-0000-000000000002');  -- MD approves and issues T1 then T2
select throws_ok(format($$select public.issue_invoice(%L, '2026-12-05')$$, tests.id('T1')), '23514', null,
                 'an invoice must be approved before it is issued');
select lives_ok(format($$select public.approve_invoice(%L)$$, tests.id('T1')), 'MD approves T1');
select lives_ok(format($$select public.approve_invoice(%L)$$, tests.id('T2')), 'MD approves T2');
select is(public.issue_invoice(tests.id('T1'), '2026-12-05'), 'INV-2026-000001', 'issuing assigns the first gap-free invoice number');
select is(public.issue_invoice(tests.id('T2'), '2026-12-05'), 'INV-2026-000002', 'numbers are sequential');
select results_eq(format($$select status, exchange_rate, due_date, approved_by, issued_by from public.invoices where id = %L$$, tests.id('T1')),
                  $$values ('issued'::text, 1.000000::numeric, '2027-01-04'::date,
                           'a3000000-0000-0000-0000-000000000002'::uuid, 'a3000000-0000-0000-0000-000000000002'::uuid)$$,
                  'issued: rate fixed, due date from the client''s credit terms, approver and issuer recorded');

-- Journal posted for T1
select ok((select e.status = 'posted' and e.source_type = 'invoice' and e.entry_number like 'JE-2026-%'
           from public.invoices i join public.journal_entries e on e.id = i.journal_entry_id where i.id = tests.id('T1')),
          'issuing posts a numbered journal entry');
select results_eq(format($$select a.system_key, l.debit, l.credit from public.journal_lines l
                          join public.ledger_accounts a on a.id = l.account_id
                          where l.entry_id = (select journal_entry_id from public.invoices where id = %L) order by a.code$$, tests.id('T1')),
                  $$values ('accounts_receivable'::text, 1650.00::numeric, 0.00::numeric),
                           ('disbursements_recoverable'::text, 0.00::numeric, 450.00::numeric),
                           ('tax_output'::text, 0.00::numeric, 150.00::numeric),
                           ('tax_nhil'::text, 0.00::numeric, 25.00::numeric),
                           ('tax_getfund'::text, 0.00::numeric, 25.00::numeric),
                           ('revenue_forwarding'::text, 0.00::numeric, 1000.00::numeric)$$,
                  'Dr receivables 1650 / Cr revenue 1000, recoverable disbursements 450, VAT 150, NHIL 25, GETFund 25 (separate accounts)');
select is((select coalesce(sum(l.credit), 0) from public.journal_lines l join public.ledger_accounts a on a.id = l.account_id
           where l.entry_id = (select journal_entry_id from public.invoices where id = tests.id('T1')) and a.account_type = 'revenue'),
          1000.00::numeric, 'recoverable disbursements are not counted as forwarding revenue');

-- Issued invoices are immutable
select throws_ok(format($$update public.invoices set notes = 'edit after issue' where id = %L$$, tests.id('T1')), '42501', null,
                 'issued invoices cannot be edited');
select is(tests.affected(format($$delete from public.invoices where id = %L$$, tests.id('T1'))), 0, 'issued invoices cannot be deleted (RLS)');
select throws_ok(format($$delete from public.invoice_items where invoice_id = %L$$, tests.id('T1')), '42501', null,
                 'lines of an issued invoice cannot be deleted');
select throws_ok(format($$select public.approve_invoice(%L)$$, tests.id('T1')), '23514', null, 'an issued invoice cannot be re-approved');
reset role; call tests.clear_claims();
select throws_ok(format($$delete from public.invoices where id = %L$$, tests.id('T1')), '42501', null,
                 'issued invoices cannot be deleted even by the table owner');

-- T4: USD invoice for A2 / S2, issued at the historical rate.
call tests.act_as('a3000000-0000-0000-0000-000000000003');
select lives_ok($$with i as (insert into public.invoices (company_id, client_id, shipment_id, currency, notes)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a2',
                            'd3000000-0000-0000-0000-000000000002', 'USD', 'T4') returning id)
                  insert into tests.ids select 'T4', id from i$$, 'USD invoice drafted');
select lives_ok(format($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'service', 'Export forwarding', 100)$$, tests.id('T4')), 'USD line');
select lives_ok(format($$select public.submit_invoice(%L)$$, tests.id('T4')), 'submitted');
call tests.act_as('a3000000-0000-0000-0000-000000000001');  -- super admin (not the drafter)
select lives_ok(format($$select public.approve_invoice(%L)$$, tests.id('T4')), 'super admin approves');
select throws_ok(format($$select public.issue_invoice(%L, '2026-01-10')$$, tests.id('T4')), '23514', null,
                 'issuing a USD invoice without a recorded rate for that date fails');
select is((select status from public.invoices where id = tests.id('T4')), 'approved', 'a failed issue leaves the invoice approved');
select is(public.issue_invoice(tests.id('T4'), '2026-11-20'), 'INV-2026-000003', 'USD invoice issued (no number consumed by the failure)');
select is((select exchange_rate from public.invoices where id = tests.id('T4')), 15.000000::numeric, 'the rate effective on the issue date is stored');
select is((select l.debit from public.journal_lines l where l.entry_id = (select journal_entry_id from public.invoices where id = tests.id('T4'))
           and l.account_id = tests.acct('accounts_receivable')), 1500.00::numeric, 'USD 100 is posted as GHS 1,500 at 15.0');
select results_eq($$select currency::text, exchange_rate from public.journal_entries e where e.id = (select journal_entry_id from public.invoices where id = tests.id('T4'))$$,
                  $$values ('USD'::text, 15.000000::numeric)$$, 'the journal keeps the document currency and rate');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 5. Client payments: partial, multiple allocations, guards, FX, reversal
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000003');  -- accountant records receipts
select lives_ok(format($$with p as (insert into public.client_payments (company_id, client_id, received_on, amount, currency, method, deposit_account_id)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', '2026-12-06', 1000, 'GHS', 'bank_transfer', %L) returning id)
                  insert into tests.ids select 'P1', id from p$$, tests.acct('bank_ghs')), 'payment P1 (GHS 1,000) recorded');
select lives_ok(format($$with p as (insert into public.client_payments (company_id, client_id, received_on, amount, currency, method, deposit_account_id)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', '2026-12-06', 1500, 'GHS', 'mobile_money', %L) returning id)
                  insert into tests.ids select 'P2', id from p$$, tests.acct('mobile_money')), 'payment P2 (GHS 1,500) recorded');
select lives_ok(format($$with p as (insert into public.client_payments (company_id, client_id, received_on, amount, currency, method, deposit_account_id)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a2', '2026-12-06', 200, 'GHS', 'cash', %L) returning id)
                  insert into tests.ids select 'P3', id from p$$, tests.acct('cash')), 'payment P3 (GHS 200, client A2) recorded');
select lives_ok(format($$with p as (insert into public.client_payments (company_id, client_id, received_on, amount, currency, method, deposit_account_id)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a2', '2026-12-06', 100, 'USD', 'bank_transfer', %L) returning id)
                  insert into tests.ids select 'P4', id from p$$, tests.acct('bank_usd')), 'payment P4 (USD 100) recorded');
select lives_ok(format($$with p as (insert into public.client_payments (company_id, client_id, received_on, amount, currency, method, deposit_account_id)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', '2026-12-07', 5000, 'GHS', 'cheque', %L) returning id)
                  insert into tests.ids select 'P5', id from p$$, tests.acct('bank_ghs')), 'payment P5 (GHS 5,000) recorded');
select throws_ok(format($$insert into public.client_payments (company_id, client_id, received_on, amount, method, deposit_account_id)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', '2026-12-06', 10, 'cash', %L)$$,
                   tests.acct('accounts_receivable')), '23514', null, 'receipts must be deposited to a cash, bank or mobile money account');
select results_eq($$select receipt_number from public.client_payments where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' order by receipt_number$$,
                  $$values ('RCT-2026-000001'), ('RCT-2026-000002'), ('RCT-2026-000003'), ('RCT-2026-000004'), ('RCT-2026-000005')$$,
                  'receipt numbers are gap-free (the rejected receipt consumed none)');
select results_eq(format($$select a.system_key, l.debit, l.credit from public.journal_lines l join public.ledger_accounts a on a.id = l.account_id
                          where l.entry_id = (select journal_entry_id from public.client_payments where id = %L) order by a.code$$, tests.id('P1')),
                  $$values ('bank_ghs'::text, 1000.00::numeric, 0.00::numeric), ('accounts_receivable'::text, 0.00::numeric, 1000.00::numeric)$$,
                  'a receipt posts Dr bank / Cr receivables');
select is((select exchange_rate from public.client_payments where id = tests.id('P4')), 15.500000::numeric, 'USD receipt uses the rate on its date');

-- Allocations
select lives_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 600)$$, tests.id('P1'), tests.id('T1')), 'P1 → T1 600 (partial)');
select results_eq(format($$select status, amount_paid, balance_due from public.invoices where id = %L$$, tests.id('T1')),
                  $$values ('partially_paid'::text, 600.00::numeric, 1050.00::numeric)$$, 'T1 is partially paid');
select throws_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 500)$$, tests.id('P1'), tests.id('T2')), '23514', null,
                 'cannot allocate more than the payment''s unallocated amount (400 left)');
select lives_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 400)$$, tests.id('P1'), tests.id('T2')), 'P1 → T2 400 (one payment, two invoices)');
select lives_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 1050)$$, tests.id('P2'), tests.id('T1')), 'P2 → T1 1050 (second payment, same invoice)');
select results_eq(format($$select status, amount_paid, balance_due from public.invoices where id = %L$$, tests.id('T1')),
                  $$values ('paid'::text, 1650.00::numeric, 0.00::numeric)$$, 'T1 is fully paid by two payments');
select throws_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 1)$$, tests.id('P2'), tests.id('T1')), '23514', null,
                 'a paid invoice accepts no further allocations');
select lives_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 450)$$, tests.id('P2'), tests.id('T2')), 'P2 → T2 450');
select throws_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 2000)$$, tests.id('P5'), tests.id('T2')), '23514', null,
                 'cannot allocate more than the invoice balance due (1,150)');
select throws_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 10)$$, tests.id('P5'), tests.id('T4')), '23514', null,
                 'a payment cannot settle another client''s invoice');
select throws_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 10)$$, tests.id('P3'), tests.id('T4')), '23514', null,
                 'payment and invoice currencies must match');

-- FX: USD 100 invoiced at 15.0 (GHS 1,500), received at 15.5 (GHS 1,550) → gain 50.
select lives_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 100)$$, tests.id('P4'), tests.id('T4')), 'P4 → T4 USD 100');
select is((select status from public.invoices where id = tests.id('T4')), 'paid', 'USD invoice paid');
select results_eq(format($$select a.system_key, l.debit, l.credit from public.journal_lines l join public.ledger_accounts a on a.id = l.account_id
                          where l.entry_id = (select fx_journal_entry_id from public.payment_allocations where payment_id = %L) order by a.code$$, tests.id('P4')),
                  $$values ('accounts_receivable'::text, 50.00::numeric, 0.00::numeric), ('fx_gain'::text, 0.00::numeric, 50.00::numeric)$$,
                  'the realised exchange gain is posted (Dr receivables 50 / Cr FX gain 50)');
select is(tests.balance('accounts_receivable', 'c4000000-0000-0000-0000-0000000000a2'), -200.00::numeric,
          'client A2 receivables net to the unallocated GHS 200 credit — no FX residue');

-- Direct changes are impossible; reversal is the only correction
select throws_ok(format($$update public.client_payments set amount = 1 where id = %L$$, tests.id('P1')), '42501', null, 'payments cannot be edited');
select throws_ok(format($$delete from public.client_payments where id = %L$$, tests.id('P1')), '42501', null, 'payments cannot be deleted');
select throws_ok($$delete from public.payment_allocations$$, '42501', null, 'allocations cannot be deleted');
select throws_ok(format($$select public.reverse_client_payment(%L, '')$$, tests.id('P1')), '23514', null, 'a reversal needs a reason');
select lives_ok(format($$select public.reverse_client_payment(%L, 'Cheque bounced')$$, tests.id('P1')), 'P1 reversed');
select results_eq(format($$select status, amount_paid from public.invoices where id in (%L, %L) order by invoice_number$$, tests.id('T1'), tests.id('T2')),
                  $$values ('partially_paid'::text, 1050.00::numeric), ('partially_paid'::text, 450.00::numeric)$$,
                  'reversing a payment re-opens the invoices it settled');
select ok((select p.status = 'reversed' and r.reversal_of_id = p.journal_entry_id and o.reversed_by_entry_id = r.id
           from public.client_payments p join public.journal_entries r on r.id = p.reversal_entry_id
           join public.journal_entries o on o.id = p.journal_entry_id where p.id = tests.id('P1')),
          'the reversal entry is linked both ways; the original stays');
select throws_ok(format($$select public.reverse_client_payment(%L, 'again')$$, tests.id('P1')), '23514', null, 'a payment is reversed only once');
select throws_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 10)$$, tests.id('P1'), tests.id('T2')), '23514', null,
                 'a reversed payment cannot be allocated');
select lives_ok(format($$select public.reverse_client_payment(%L, 'Wrong client')$$, tests.id('P4')), 'USD payment reversed');
select is(tests.balance('accounts_receivable', 'c4000000-0000-0000-0000-0000000000a2'), 1300.00::numeric,
          'reversal also reverses the FX difference (receivables back to 1,500 − 200)');
select is((select status from public.invoices where id = tests.id('T4')), 'issued', 'T4 is unpaid again');

-- Void
select throws_ok(format($$select public.void_invoice(%L, 'Duplicate')$$, tests.id('T4')), '42501', null, 'an accountant cannot void invoices');
call tests.act_as('a3000000-0000-0000-0000-000000000002');
select throws_ok(format($$select public.void_invoice(%L, 'Duplicate')$$, tests.id('T1')), '23514', null,
                 'an invoice with payments cannot be voided');
select lives_ok(format($$select public.void_invoice(%L, 'Raised in error')$$, tests.id('T4')), 'MD voids the unpaid invoice');
select ok((select i.status = 'voided' and i.invoice_number = 'INV-2026-000003' and e.reversal_of_id = i.journal_entry_id
           from public.invoices i join public.journal_entries e on e.id = i.void_journal_entry_id where i.id = tests.id('T4')),
          'voiding keeps the number and posts a reversal');
select is(tests.balance('accounts_receivable', 'c4000000-0000-0000-0000-0000000000a2'), -200.00::numeric, 'the void clears the receivable');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 6. Manual journals: balanced, immutable once posted, reversible
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000003');
select lives_ok($$with e as (insert into public.journal_entries (company_id, entry_date, description, currency)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', '2026-12-07', 'Office supplies from petty cash', 'GHS') returning id)
                  insert into tests.ids select 'J1', id from e$$, 'accountant drafts a manual journal');
select throws_ok($$insert into public.journal_entries (company_id, entry_date, description, currency, status)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', '2026-12-07', 'Sneaky posted', 'GHS', 'posted')$$, '42501', null,
                 'entries cannot be inserted as posted');
select lives_ok(format($$insert into public.journal_lines (company_id, entry_id, account_id, debit) values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 100)$$,
                tests.id('J1'), tests.acct_code('6000')), 'debit line');
select lives_ok(format($$insert into public.journal_lines (company_id, entry_id, account_id, credit) values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 60)$$,
                tests.id('J1'), tests.acct('cash')), 'credit line');
select throws_ok(format($$insert into public.journal_lines (company_id, entry_id, account_id, debit, credit) values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 5, 5)$$,
                 tests.id('J1'), tests.acct('cash')), '23514', null, 'a line is either a debit or a credit');
select throws_ok(format($$select public.post_journal_entry(%L)$$, tests.id('J1')), '23514', null, 'an unbalanced entry cannot be posted');
select lives_ok(format($$insert into public.journal_lines (company_id, entry_id, account_id, credit) values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 40)$$,
                tests.id('J1'), tests.acct('cash')), 'balancing line');
select throws_ok(format($$update public.journal_entries set status = 'posted' where id = %L$$, tests.id('J1')), '42501', null,
                 'posting only through post_journal_entry()');
select ok(public.post_journal_entry(tests.id('J1')) like 'JE-2026-%', 'balanced entry posts with a number');
select throws_ok(format($$update public.journal_entries set description = 'edited' where id = %L$$, tests.id('J1')), '42501', null,
                 'posted entries are immutable');
select throws_ok(format($$update public.journal_lines set debit = 1 where entry_id = %L and debit > 0$$, tests.id('J1')), '42501', null,
                 'posted lines are immutable');
select is(tests.affected(format($$delete from public.journal_entries where id = %L$$, tests.id('J1'))), 0, 'posted entries cannot be deleted');
select lives_ok(format($$select public.reverse_journal_entry(%L, 'Posted to the wrong period')$$, tests.id('J1')), 'manual entry reversed');
select throws_ok(format($$select public.reverse_journal_entry(%L, 'again')$$, tests.id('J1')), '23514', null, 'entries are reversed only once');
select throws_ok(format($$select public.reverse_journal_entry((select journal_entry_id from public.invoices where id = %L), 'nope')$$, tests.id('T1')),
                 '23514', null, 'system entries are reversed only through their source document');
select throws_ok($$select app.post_system_entry('a0a0a0a0-0000-0000-0000-0000000000a3', '2026-12-07', 'x', 'manual', null, 'GHS', 1, '[]'::jsonb)$$,
                 '42501', null, 'internal posting functions are not callable by users');
reset role; call tests.clear_claims();
select throws_ok(format($$delete from public.journal_entries where id = %L$$, tests.id('J1')), '42501', null,
                 'posted entries cannot be deleted even by the table owner');

-- ===========================================================================
-- 7. Suppliers, expenses (incl. disbursements) and supplier payments
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000003');
select lives_ok($$with s as (insert into public.suppliers (company_id, name, supplier_type, shipping_line_id, payment_terms_days)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'Maersk Ghana', 'shipping_line', 'e2000000-0000-0000-0000-0000000000a1', 30) returning id)
                  insert into tests.ids select 'SUP1', id from s$$, 'supplier linked to the Phase 2 shipping line');
select throws_ok($$insert into public.suppliers (company_id, name, shipping_line_id)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'Cross-tenant', 'e2000000-0000-0000-0000-0000000000b1')$$, '23503', null,
                 'a supplier cannot reference another company''s shipping line');

-- E1: ordinary expense on credit (accounts payable)
select lives_ok(format($$with x as (insert into public.expenses (company_id, category_id, supplier_id, shipment_id, description, amount, incurred_on)
                   select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, %L, 'd3000000-0000-0000-0000-000000000001', 'Terminal handling', 300, '2026-12-06'
                   from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and not c.is_disbursement_default
                   order by c.name limit 1 returning id)
                  insert into tests.ids select 'E1', id from x$$, tests.id('SUP1')), 'expense on credit recorded against a shipment');
select ok((select e.expense_number = 'EXPN-2026-000001' and l.debit = 300 and a.account_type = 'expense'
           from public.expenses e join public.journal_lines l on l.entry_id = e.journal_entry_id and l.debit > 0
           join public.ledger_accounts a on a.id = l.account_id where e.id = tests.id('E1')),
          'Dr the category''s expense account');
select is(tests.balance('accounts_payable'), -300.00::numeric, 'Cr accounts payable 300');

-- E2: disbursement paid for client A1 (shipment S1) from the bank
select lives_ok(format($$with x as (insert into public.expenses (company_id, category_id, shipment_id, client_id, is_disbursement, description, amount, incurred_on, paid_from_account_id)
                   select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, 'd3000000-0000-0000-0000-000000000001', 'c4000000-0000-0000-0000-0000000000a1',
                          true, 'Import duty paid for client', 450, '2026-12-06', %L
                   from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and c.is_disbursement_default returning id)
                  insert into tests.ids select 'E2', id from x$$, tests.acct('bank_ghs')), 'disbursement recorded');
select results_eq(format($$select a.system_key, l.debit, l.credit from public.journal_lines l join public.ledger_accounts a on a.id = l.account_id
                          where l.entry_id = (select journal_entry_id from public.expenses where id = %L) order by a.code$$, tests.id('E2')),
                  $$values ('bank_ghs'::text, 0.00::numeric, 450.00::numeric), ('disbursements_recoverable'::text, 450.00::numeric, 0.00::numeric)$$,
                  'a disbursement is a recoverable asset — never an expense or revenue');
select is(tests.balance('disbursements_recoverable', 'c4000000-0000-0000-0000-0000000000a1'), 0.00::numeric,
          'paid disbursement (Dr 450) is cleared by the invoiced disbursement line (Cr 450)');
select throws_ok($$insert into public.expenses (company_id, category_id, is_disbursement, description, amount, incurred_on, paid_from_account_id)
                   select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, true, 'No client', 10, '2026-12-06', tests.acct('cash')
                   from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and c.is_disbursement_default$$,
                 '23514', null, 'a disbursement must name the client it is recoverable from');
select throws_ok($$insert into public.expenses (company_id, category_id, shipment_id, client_id, is_disbursement, description, amount, incurred_on, paid_from_account_id)
                   select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, 'd3000000-0000-0000-0000-000000000002', 'c4000000-0000-0000-0000-0000000000a1',
                          true, 'Wrong shipment', 10, '2026-12-06', tests.acct('cash')
                   from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and c.is_disbursement_default$$,
                 '23514', null, 'a disbursement''s shipment must belong to the same client');
select throws_ok($$insert into public.expenses (company_id, category_id, description, amount, incurred_on)
                   select 'a0a0a0a0-0000-0000-0000-0000000000a3', c.id, 'Neither paid nor owed', 10, '2026-12-06'
                   from public.expense_categories c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' limit 1$$,
                 '23514', null, 'an expense is either paid from an account or owed to a supplier');
select is((select max(expense_number) from public.expenses where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3'), 'EXPN-2026-000002',
          'rejected expenses consume no numbers');

-- Supplier payment settles the payable
select lives_ok(format($$with x as (insert into public.supplier_payments (company_id, supplier_id, paid_on, amount, method, paid_from_account_id)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, '2026-12-07', 300, 'bank_transfer', %L) returning id)
                  insert into tests.ids select 'SP1', id from x$$, tests.id('SUP1'), tests.acct('bank_ghs')), 'supplier paid');
select ok((select payment_number = 'PAY-2026-000001' from public.supplier_payments where id = tests.id('SP1')), 'PAY numbering');
select is(tests.balance('accounts_payable'), 0.00::numeric, 'Dr payables / Cr bank clears the supplier balance');
select throws_ok(format($$update public.supplier_payments set amount = 1 where id = %L$$, tests.id('SP1')), '42501', null, 'supplier payments cannot be edited');
select throws_ok(format($$update public.expenses set amount = 1 where id = %L$$, tests.id('E1')), '42501', null, 'expenses cannot be edited');
select lives_ok(format($$select public.reverse_supplier_payment(%L, 'Paid twice by bank')$$, tests.id('SP1')), 'supplier payment reversed');
select is(tests.balance('accounts_payable'), -300.00::numeric, 'the payable is owed again');
select lives_ok(format($$select public.reverse_expense(%L, 'Wrong supplier invoice')$$, tests.id('E1')), 'expense reversed');
select is(tests.balance('accounts_payable'), 0.00::numeric, 'reversing the expense clears the payable');
select is((select status from public.expenses where id = tests.id('E1')), 'reversed', 'the expense is kept, marked reversed');
reset role; call tests.clear_claims();
select throws_ok(format($$delete from public.expenses where id = %L$$, tests.id('E1')), '42501', null, 'expenses cannot be deleted even by the owner');

select is(tests.unbalanced_entries(), 0::bigint, 'every posted journal entry in the company balances');
select is((select count(*)::int from public.journal_entries where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' and status = 'posted'
           and entry_number is null), 0, 'every posted entry is numbered');

-- ===========================================================================
-- 8. Access control: operational staff, portal users and other companies see nothing
-- ===========================================================================
select ok(tests.visible_finance_rows() > 0, 'fixture: company A3 has finance rows');

call tests.act_as('a3000000-0000-0000-0000-000000000004');
select is(tests.visible_finance_rows(), 0::bigint, 'operations manager sees no finance rows (incl. financial audit entries)');
select throws_ok(format($$select public.submit_invoice(%L)$$, tests.id('T2')), '42501', null, 'operations manager cannot use invoice RPCs');
select throws_ok($$insert into public.suppliers (company_id, name) values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'Ops supplier')$$, '42501', null,
                 'operations manager cannot create suppliers');
call tests.act_as('a3000000-0000-0000-0000-000000000005');
select is(tests.visible_finance_rows(), 0::bigint, 'export officer sees no finance rows');
call tests.act_as('a3000000-0000-0000-0000-000000000006');
select is(tests.visible_finance_rows(), 0::bigint, 'import officer sees no finance rows');
call tests.act_as('a3000000-0000-0000-0000-000000000007');
select is(tests.visible_finance_rows(), 0::bigint, 'documentation officer sees no finance rows');
call tests.act_as('a3000000-0000-0000-0000-000000000008');
select is(tests.visible_finance_rows(), 0::bigint, 'operations staff sees no finance rows');
select throws_ok($$insert into public.journal_entries (company_id, entry_date, description, currency)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', '2026-12-07', 'Ops journal', 'GHS')$$, '42501', null,
                 'operations staff cannot create journal entries');
select throws_ok(format($$select public.reverse_expense(%L, 'not allowed')$$, tests.id('E2')), '42501', null,
                 'operations staff cannot reverse expenses');
call tests.act_as('a3000000-0000-0000-0000-000000000009');
select is(tests.visible_finance_rows(), 0::bigint, 'portal users see no finance rows in Phase 3 (portal invoices come later)');
call tests.act_as('b3000000-0000-0000-0000-000000000001');
select is(tests.visible_finance_rows(), 0::bigint, 'another company''s administrator sees none of company A3''s finance rows');
select throws_ok(format($$select public.reverse_client_payment(%L, 'cross tenant')$$, tests.id('P2')), '42501', null,
                 'another company cannot reverse company A3''s payments');
select throws_ok(format($$insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, %L, 1)$$, tests.id('P5'), tests.id('T2')), '42501', null,
                 'another company cannot allocate company A3''s payments');

call tests.act_as('a3000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.ledger_accounts), 29, 'the accountant sees only their own company''s chart of accounts');
select ok((select count(*) from public.audit_logs where is_financial) > 0, 'the accountant sees financial audit entries');

-- ===========================================================================
-- 9. Financial audit trail
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000010');  -- audit.view without finance
select is((select count(*)::int from public.audit_logs where is_financial), 0, 'an audit.view-only role cannot see financial audit entries');
select ok((select count(*) from public.audit_logs where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3') > 0,
          'it still sees the operational audit trail');
call tests.act_as('a3000000-0000-0000-0000-000000000002');
select ok((select count(*) from public.audit_logs where entity_type = 'invoices' and entity_id = tests.id('T1')::text) >= 3,
          'invoice workflow changes are audited');
select ok((select count(*) from public.audit_logs where entity_type = 'client_payments') > 0, 'payments are audited');
select ok((select count(*) from public.audit_logs where entity_type = 'journal_entries') > 0, 'journal entries are audited');
select throws_ok($$delete from public.audit_logs where is_financial$$, '42501', null, 'financial audit entries cannot be deleted');
reset role; call tests.clear_claims();
select ok((select count(*) from public.audit_logs where entity_type = 'invoices' and new_data ->> 'status' = 'issued'
           and actor_id = 'a3000000-0000-0000-0000-000000000002') > 0, 'the issuer is recorded in the audit trail');

-- ===========================================================================
-- 10. Tax codes and rates (VAT Act 2025, Act 1151)
-- ===========================================================================
select results_eq($$select c.code, (select coalesce(sum(t.rate), 0) from app.tax_components(c.id, '2026-06-01') t)
                    from public.tax_codes c where c.company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3' order by c.code$$,
                  $$values ('EXEMPT'::text, 0::numeric), ('STD'::text, 20.000::numeric), ('ZERO'::text, 0.000::numeric)$$,
                  'each company gets STD (20% in total), ZERO and EXEMPT tax codes');
select is((select count(*)::int from app.tax_components(tests.tax('STD'), '2025-12-31')), 0,
          'no standard rates are seeded before Act 1151 took effect (1 Jan 2026)');
call tests.act_as('a3000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.tax_codes) + (select count(*)::int from public.tax_rates)
        + (select count(*)::int from public.invoice_item_taxes), 0, 'operational staff see no tax codes, rates or breakdowns');
call tests.act_as('a3000000-0000-0000-0000-000000000003');
select throws_ok(format($$update public.tax_rates set rate = 12 where tax_code_id = %L$$, tests.tax('STD')), '42501', null,
                 'tax rates cannot be edited');
select throws_ok($$insert into public.invoice_item_taxes (company_id, item_id, component, rate, amount)
                   select company_id, id, 'vat', 1, 1 from public.invoice_items limit 1$$, '42501', null,
                 'the tax breakdown is written only by the database');
-- A rate change after lines were saved blocks issuing until the lines are re-saved.
select lives_ok($$with i as (insert into public.invoices (company_id, client_id, notes)
                    values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'T6') returning id)
                  insert into tests.ids select 'T6', id from i$$, 'invoice T6 drafted');
select lives_ok(format($$insert into public.invoice_items (company_id, invoice_id, item_type, description, unit_price, tax_code_id)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'service', 'Agency fee', 100, %L)$$, tests.id('T6'), tests.tax('STD')),
                'standard-rated line');
select is((select tax_amount from public.invoice_items where invoice_id = tests.id('T6')), 20.00::numeric, 'GHS 100 at 20% = GHS 20 tax');
select lives_ok(format($$select public.submit_invoice(%L)$$, tests.id('T6')), 'submitted');
select lives_ok(format($$insert into public.tax_rates (company_id, tax_code_id, component, rate, effective_from)
                   values ('a0a0a0a0-0000-0000-0000-0000000000a3', %L, 'vat', 16, app.today_gh())$$, tests.tax('STD')),
                'a new VAT rate is recorded (append-only history)');
call tests.act_as('a3000000-0000-0000-0000-000000000002');
select lives_ok(format($$select public.approve_invoice(%L)$$, tests.id('T6')), 'approved');
select throws_ok(format($$select public.issue_invoice(%L, app.today_gh())$$, tests.id('T6')), '23514', null,
                 'issuing is refused when the rates changed after the lines were saved');
select lives_ok(format($$select public.reject_invoice(%L, 'VAT rate changed')$$, tests.id('T6')), 'sent back to draft');
call tests.act_as('a3000000-0000-0000-0000-000000000003');
select lives_ok(format($$update public.invoice_items set description = 'Agency fee (re-saved)' where invoice_id = %L$$, tests.id('T6')),
                'drafter re-saves the line');
select is((select tax_amount from public.invoice_items where invoice_id = tests.id('T6')), 21.00::numeric, 're-saved line uses the new rates (16 + 2.5 + 2.5)');
reset role; call tests.clear_claims();

-- ===========================================================================
-- 11. Deleting a company (E2E reseeding, offboarding) removes its finance data
-- ===========================================================================
select lives_ok($$delete from public.companies where id = 'a0a0a0a0-0000-0000-0000-0000000000a3'$$,
                'a company with posted finance data can still be deleted as a whole (cascade)');
select is((select count(*)::int from public.journal_lines where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
        + (select count(*)::int from public.invoices where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3')
        + (select count(*)::int from public.exchange_rates where company_id = 'a0a0a0a0-0000-0000-0000-0000000000a3'), 0,
          'no finance rows survive their company');

select * from finish();
rollback;
