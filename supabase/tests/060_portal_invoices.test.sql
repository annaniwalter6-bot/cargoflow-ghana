-- Phase 4 Task 5 tests: client portal invoice functions. Portal users only see
-- their own issued invoices through client-safe functions, never drafts,
-- pending/approved-unissued invoices, internal comments or other finance data.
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

-- Invoices for the portal client (A1) at every workflow stage, plus one for another client (A2).
call tests.issued_invoice('ISSUED', 'c4000000-0000-0000-0000-0000000000a1', 100);
call tests.issued_invoice('PAID', 'c4000000-0000-0000-0000-0000000000a1', 50);
call tests.issued_invoice('OTHER', 'c4000000-0000-0000-0000-0000000000a2', 70);
-- Approved but not issued; rejected once so it carries an internal approval comment.
call tests.act_as('a3000000-0000-0000-0000-000000000003');
with x as (insert into public.invoices (company_id, client_id, currency, shipment_id) values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'GHS', 'd3000000-0000-0000-0000-000000000001') returning id)
insert into tests.ids select 'APPROVED', id from x;
insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price)
values ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('APPROVED'), 'service', 'Fee', 1, 10);
select public.submit_invoice(tests.id('APPROVED'));
call tests.act_as('a3000000-0000-0000-0000-000000000001');
select public.reject_invoice(tests.id('APPROVED'), 'INTERNAL: margin too low');
call tests.act_as('a3000000-0000-0000-0000-000000000003');
select public.submit_invoice(tests.id('APPROVED'));
call tests.act_as('a3000000-0000-0000-0000-000000000001');
select public.approve_invoice(tests.id('APPROVED'));
call tests.act_as('a3000000-0000-0000-0000-000000000003');
with x as (insert into public.invoices (company_id, client_id, currency) values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'GHS') returning id)
insert into tests.ids select 'DRAFT', id from x;
insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price)
values ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('DRAFT'), 'service', 'Fee', 1, 10);
with x as (insert into public.invoices (company_id, client_id, currency) values ('a0a0a0a0-0000-0000-0000-0000000000a3', 'c4000000-0000-0000-0000-0000000000a1', 'GHS') returning id)
insert into tests.ids select 'PENDING', id from x;
insert into public.invoice_items (company_id, invoice_id, item_type, description, quantity, unit_price)
values ('a0a0a0a0-0000-0000-0000-0000000000a3', tests.id('PENDING'), 'service', 'Fee', 1, 10);
select public.submit_invoice(tests.id('PENDING'));

-- Payments: PAID settled in full; ISSUED part-paid then that payment reversed; a second partial payment stands.
insert into tests.ids select 'PAY1', tests.pay('22222222-0000-4000-8000-000000000001', 'c4000000-0000-0000-0000-0000000000a1', 50,
  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('PAID'), 'amount', 50)));
insert into tests.ids select 'PAY2', tests.pay('22222222-0000-4000-8000-000000000002', 'c4000000-0000-0000-0000-0000000000a1', 30,
  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('ISSUED'), 'amount', 30)));
select public.reverse_client_payment(tests.id('PAY2'), 'INTERNAL: bounced');
insert into tests.ids select 'PAY3', tests.pay('22222222-0000-4000-8000-000000000003', 'c4000000-0000-0000-0000-0000000000a1', 40,
  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('ISSUED'), 'amount', 40)));
insert into tests.ids select 'PAYB', tests.pay('22222222-0000-4000-8000-000000000004', 'c4000000-0000-0000-0000-0000000000a2', 70,
  jsonb_build_array(jsonb_build_object('invoice_id', tests.id('OTHER'), 'amount', 70)));

-- ===========================================================================
-- 1. The portal user sees only their own issued invoices
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000009');
select results_eq($$select id from public.portal_list_invoices() order by id$$, $$select x from (values (tests.id('ISSUED')), (tests.id('PAID'))) v(x) order by x$$,
              'portal list: own issued invoices only (no draft, pending, approved or other client)');
select results_eq($$select status, total, amount_paid, balance_due from public.portal_list_invoices() where id = tests.id('ISSUED')$$,
                  $$values ('partially_paid'::text, 100.00::numeric, 40.00::numeric, 60.00::numeric)$$, 'balances come from the invoice record');
select ok((select bool_and(invoice_number ~ '^INV-') from public.portal_list_invoices()), 'every listed invoice has its issued number');
select is((select count(*)::int from public.portal_get_invoice(tests.id('ISSUED'))), 1, 'own issued invoice opens');
select is((select count(*)::int from public.portal_get_invoice(tests.id('DRAFT'))), 0, 'draft invoice is not returned');
select is((select count(*)::int from public.portal_get_invoice(tests.id('PENDING'))), 0, 'pending-approval invoice is not returned');
select is((select count(*)::int from public.portal_get_invoice(tests.id('APPROVED'))), 0, 'approved-but-unissued invoice is not returned');
select is((select count(*)::int from public.portal_get_invoice(tests.id('OTHER'))), 0, 'another client''s invoice is not returned');
select is((select count(*)::int from public.portal_invoice_lines(tests.id('DRAFT'))), 0, 'no lines of a draft');
select is((select count(*)::int from public.portal_invoice_lines(tests.id('OTHER'))), 0, 'no lines of another client''s invoice');
select is((select count(*)::int from public.portal_invoice_taxes(tests.id('OTHER'))), 0, 'no tax rows of another client''s invoice');
select is((select count(*)::int from public.portal_invoice_payments(tests.id('OTHER'))), 0, 'no payments of another client''s invoice');
select is((select count(*)::int from public.portal_invoice_lines(tests.id('ISSUED'))), 1, 'own lines are returned');

-- ===========================================================================
-- 2. No internal columns: the function signatures carry none of them
-- ===========================================================================
select ok(not exists (
  select 1 from information_schema.parameters
  where specific_schema = 'public' and parameter_mode in ('OUT', 'INOUT')
    and specific_name ~ '^portal_(list_invoices|get_invoice|invoice_lines|invoice_taxes|invoice_payments|list_payments)_\d+$'
    and parameter_name in ('drafted_by', 'approved_by', 'issued_by', 'rejection_reason', 'reversal_reason', 'exchange_rate',
                           'journal_entry_id', 'deposit_account_id', 'account_id', 'created_by', 'submission_id')
), 'portal functions expose no internal approval, accounting or staff columns');

-- ===========================================================================
-- 3. Payment history
-- ===========================================================================
select results_eq($$select receipt_number ~ '^RCT-', amount, reversed from public.portal_invoice_payments(tests.id('ISSUED')) order by amount$$,
                  $$values (true, 30.00::numeric, true), (true, 40.00::numeric, false)$$, 'invoice payment history includes the reversal flag');
select results_eq($$select amount from public.portal_list_payments() order by amount$$, $$values (30.00::numeric), (40.00::numeric), (50.00::numeric)$$,
              'payment list: own receipts only');

-- ===========================================================================
-- 4. Direct table access stays closed for portal users
-- ===========================================================================
select is((select count(*)::int from public.invoices), 0, 'no direct read of invoices');
select is((select count(*)::int from public.invoice_items), 0, 'no direct read of invoice lines');
select is((select count(*)::int from public.client_payments), 0, 'no direct read of payments');
select is((select count(*)::int from public.journal_entries), 0, 'no direct read of journals');
select is((select count(*)::int from public.expenses), 0, 'no direct read of expenses');
select is((select count(*)::int from public.supplier_payments), 0, 'no direct read of supplier payments');
select is((select count(*)::int from public.ledger_accounts), 0, 'no direct read of the chart of accounts');
select is((select count(*)::int from public.audit_logs where entity_type = 'invoices'), 0, 'no read of invoice audit history (approval comments)');

-- ===========================================================================
-- 5. Staff (even finance) get nothing from the portal functions
-- ===========================================================================
call tests.act_as('a3000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.portal_list_invoices()), 0, 'staff: portal list is empty');
select is((select count(*)::int from public.portal_get_invoice(tests.id('ISSUED'))), 0, 'staff: portal invoice is empty');

select * from finish();
rollback;
