-- Supplier bills and payments: balances from the ledger, unpaid part of each
-- bill (newest bills carry the balance), overdue amounts, idempotent payments,
-- finance-only access. Rolled back.
begin;

create extension if not exists pgtap with schema extensions;
select no_plan();

create schema tests;
grant usage on schema tests to authenticated, anon;
create procedure tests.act_as(p_user uuid)
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create procedure tests.as_postgres()
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
grant execute on procedure tests.act_as(uuid), tests.as_postgres() to authenticated;
create function tests.acct(p_key text) returns uuid language sql stable security definer as $$
  select id from public.ledger_accounts where company_id = 'a0a0a0a0-0000-0000-0000-000000000a15' and system_key = p_key $$;
create function tests.cat() returns uuid language sql stable security definer as $$
  select id from public.expense_categories where company_id = 'a0a0a0a0-0000-0000-0000-000000000a15' and not is_disbursement_default order by name limit 1 $$;
create table tests.ids (k text primary key, id uuid not null);
grant select, insert on tests.ids to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Company A15: super admin ...01, accountant ...02, operations staff ...03. Company B15: super admin.
insert into auth.users (id, email, aud, role) values
  ('a1500000-0000-0000-0000-000000000001', 'sa@a15.test', 'authenticated', 'authenticated'),
  ('a1500000-0000-0000-0000-000000000002', 'acc@a15.test', 'authenticated', 'authenticated'),
  ('a1500000-0000-0000-0000-000000000003', 'ops@a15.test', 'authenticated', 'authenticated'),
  ('b1500000-0000-0000-0000-000000000001', 'sa@b15.test', 'authenticated', 'authenticated');
insert into public.companies (id, name) values
  ('a0a0a0a0-0000-0000-0000-000000000a15', 'Company A15'),
  ('b0b0b0b0-0000-0000-0000-000000000b15', 'Company B15');
insert into public.company_members (company_id, user_id, role_id)
select v.c::uuid, v.u::uuid, r.id from (values
  ('a0a0a0a0-0000-0000-0000-000000000a15', 'a1500000-0000-0000-0000-000000000001', 'super_admin'),
  ('a0a0a0a0-0000-0000-0000-000000000a15', 'a1500000-0000-0000-0000-000000000002', 'accountant'),
  ('a0a0a0a0-0000-0000-0000-000000000a15', 'a1500000-0000-0000-0000-000000000003', 'operations_staff'),
  ('b0b0b0b0-0000-0000-0000-000000000b15', 'b1500000-0000-0000-0000-000000000001', 'super_admin')
) v(c, u, k) join public.roles r on r.key = v.k;

-- ===========================================================================
-- 1. Bills and a payment, recorded by the accountant
-- ===========================================================================
call tests.act_as('a1500000-0000-0000-0000-000000000002');
with s as (insert into public.suppliers (company_id, name, supplier_type, payment_terms_days)
           values ('a0a0a0a0-0000-0000-0000-000000000a15', 'Tema Haulage Ltd', 'haulier', 30) returning id)
insert into tests.ids select 'S1', id from s;
with s as (insert into public.suppliers (company_id, name) values ('a0a0a0a0-0000-0000-0000-000000000a15', 'Quiet Supplier') returning id)
insert into tests.ids select 'S2', id from s;

insert into public.expenses (company_id, category_id, supplier_id, description, amount, incurred_on)
values ('a0a0a0a0-0000-0000-0000-000000000a15', tests.cat(), (select id from tests.ids where k = 'S1'), 'Haulage January', 1000, '2026-01-05');
insert into public.expenses (company_id, category_id, supplier_id, description, amount, currency, exchange_rate, incurred_on)
values ('a0a0a0a0-0000-0000-0000-000000000a15', tests.cat(), (select id from tests.ids where k = 'S1'), 'Haulage March (USD)', 100, 'USD', 15, '2026-03-01');
insert into public.expenses (company_id, category_id, supplier_id, description, amount, incurred_on)
values ('a0a0a0a0-0000-0000-0000-000000000a15', tests.cat(), (select id from tests.ids where k = 'S1'), 'Haulage this week', 500, app.today_gh());
-- Paid at once: not a bill.
insert into public.expenses (company_id, category_id, supplier_id, description, amount, incurred_on, paid_from_account_id)
values ('a0a0a0a0-0000-0000-0000-000000000a15', tests.cat(), (select id from tests.ids where k = 'S1'), 'Fuel paid in cash', 200, '2026-02-01', tests.acct('cash'));

select lives_ok($$
  with p as (insert into public.supplier_payments (company_id, supplier_id, paid_on, amount, method, paid_from_account_id, submission_id)
             values ('a0a0a0a0-0000-0000-0000-000000000a15', (select id from tests.ids where k = 'S1'), '2026-04-01', 1200, 'bank_transfer',
                     tests.acct('bank_ghs'), '5b000000-0000-4000-8000-000000000001') returning id)
  insert into tests.ids select 'P1', id from p $$, 'accountant records a supplier payment with a submission key');
select throws_ok($$
  insert into public.supplier_payments (company_id, supplier_id, paid_on, amount, method, paid_from_account_id, submission_id)
  values ('a0a0a0a0-0000-0000-0000-000000000a15', (select id from tests.ids where k = 'S1'), '2026-04-01', 1200, 'bank_transfer',
          tests.acct('bank_ghs'), '5b000000-0000-4000-8000-000000000001') $$,
  '23505', null, 'the same payment form submitted twice is refused');

-- ===========================================================================
-- 2. Balances
-- ===========================================================================
select is((select owed_base from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Tema Haulage Ltd'),
  1800.00::numeric, 'owed = bills 1,000 + 1,500 (USD at 15) + 500 − payment 1,200, from the ledger');
select is((select overdue_base from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Tema Haulage Ltd'),
  1300.00::numeric, 'overdue: the unpaid part of the March bill (the January bill counts as paid first)');
select is((select unpaid_bills from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Tema Haulage Ltd'),
  2, 'two bills still (partly) unpaid');
select is((select oldest_unpaid_due from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Tema Haulage Ltd'),
  '2026-03-31'::date, 'oldest unpaid bill was due 30 days after 1 March');
select is((select last_payment_on from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Tema Haulage Ltd'),
  '2026-04-01'::date, 'last payment date');
select is((select owed_base from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Quiet Supplier'),
  0.00::numeric, 'a supplier with nothing recorded owes nothing');

select results_eq(
  $$ select expense_number is not null, amount_base, unpaid_base, due_on from public.supplier_open_bills('a0a0a0a0-0000-0000-0000-000000000a15', (select id from tests.ids where k = 'S1')) $$,
  $$ values (true, 500.00::numeric, 500.00::numeric, app.today_gh() + 30),
            (true, 1500.00::numeric, 1300.00::numeric, '2026-03-31'::date),
            (true, 1000.00::numeric, 0.00::numeric, '2026-02-04'::date) $$,
  'bills newest first with their unpaid part and due date; the cash-paid expense is not a bill');

-- Reversing the payment puts the whole amount back.
call tests.act_as('a1500000-0000-0000-0000-000000000001');
select lives_ok($$ select public.reverse_supplier_payment((select id from tests.ids where k = 'P1'), 'Paid to the wrong supplier') $$, 'payment reversed');
select is((select owed_base from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Tema Haulage Ltd'),
  3000.00::numeric, 'after the reversal everything is owed again');
select is((select unpaid_base from public.supplier_open_bills('a0a0a0a0-0000-0000-0000-000000000a15', (select id from tests.ids where k = 'S1')) where amount_base = 1000),
  1000.00::numeric, 'the January bill is unpaid again');
select is((select last_payment_on from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') where name = 'Tema Haulage Ltd'),
  null::date, 'reversed payments do not count as the last payment');

-- ===========================================================================
-- 3. Access
-- ===========================================================================
call tests.act_as('a1500000-0000-0000-0000-000000000003');
select throws_ok($$ select * from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') $$, '42501', null,
  'operations staff cannot see supplier balances');
select throws_ok($$ select * from public.supplier_open_bills('a0a0a0a0-0000-0000-0000-000000000a15') $$, '42501', null,
  'nor the bills');
select throws_ok($$ insert into public.supplier_payments (company_id, supplier_id, paid_on, amount, method, paid_from_account_id)
  values ('a0a0a0a0-0000-0000-0000-000000000a15', (select id from tests.ids where k = 'S1'), '2026-04-02', 10, 'cash', tests.acct('cash')) $$,
  '42501', null, 'nor record supplier payments');
call tests.act_as('b1500000-0000-0000-0000-000000000001');
select throws_ok($$ select * from public.supplier_balances('a0a0a0a0-0000-0000-0000-000000000a15') $$, '42501', null,
  'another company cannot see these balances');
call tests.as_postgres();
select is(has_function_privilege('anon', 'public.supplier_balances(uuid)', 'execute'), false, 'anonymous users cannot call it');

select * from finish();
rollback;
