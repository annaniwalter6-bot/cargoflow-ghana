-- Phase 4, Task 3: client payment recording from the UI.
--
-- Thin, transactional wrappers over the existing Phase 3 logic. Every rule
-- (receipt numbering, exchange rate resolution, journal posting, same
-- client/currency, invoice balance, FX differences, paid status) stays in the
-- existing client_payments / payment_allocations triggers; these functions are
-- SECURITY INVOKER, so RLS, column grants and finance.manage still apply.
--
--  * record_client_payment: one transaction for the receipt and its
--    allocations (all or nothing), idempotent per submission id so a double
--    submit or a retried request never records the same payment twice.
--  * allocate_client_payment: allocate a payment's unallocated credit later.
--  * Allocations are inserted one statement at a time, and a new end-of-statement
--    check refuses any insert that would allocate more than the payment amount
--    (row triggers cannot see sibling rows of a multi-row INSERT).

-- ---------------------------------------------------------------------------
-- 1. Idempotency key
-- ---------------------------------------------------------------------------
alter table public.client_payments add column submission_id uuid;
create unique index client_payments_submission_uidx on public.client_payments (company_id, submission_id)
  where submission_id is not null;
comment on column public.client_payments.submission_id is
  'Client-generated id of the form submission that recorded the payment; makes recording idempotent.';
grant insert (submission_id) on public.client_payments to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Statement-level guard: total allocations never exceed the payment
-- ---------------------------------------------------------------------------
create function app.payment_allocations_within_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- AFTER ROW triggers fire at the end of the statement and see every row it inserted.
  if (select coalesce(sum(a.amount), 0) from public.payment_allocations a
       where a.payment_id = new.payment_id and a.reversed_at is null)
     > (select p.amount from public.client_payments p where p.id = new.payment_id) then
    raise exception 'Allocations exceed the payment amount' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;
create trigger payment_allocations_within_payment after insert on public.payment_allocations
  for each row execute function app.payment_allocations_within_payment();
revoke all on function app.payment_allocations_within_payment() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Allocation helper (one INSERT per allocation so each sees the previous)
-- ---------------------------------------------------------------------------
create function app.insert_allocations(p_company_id uuid, p_payment_id uuid, p_allocations jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a jsonb;
  v_invoice uuid;
  v_amount numeric;
begin
  if p_allocations is null or jsonb_typeof(p_allocations) <> 'array' then
    raise exception 'Allocations must be a list' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_array_length(p_allocations) > 100 then
    raise exception 'Too many allocations' using errcode = 'invalid_parameter_value';
  end if;
  if (select count(*) <> count(distinct x ->> 'invoice_id') from jsonb_array_elements(p_allocations) x) then
    raise exception 'Each invoice can be allocated only once per request' using errcode = 'check_violation';
  end if;
  for a in select * from jsonb_array_elements(p_allocations) loop
    v_invoice := app.try_uuid(a ->> 'invoice_id');
    v_amount := (a ->> 'amount')::numeric;
    if v_invoice is null or v_amount is null or v_amount <= 0 then
      raise exception 'Each allocation needs an invoice and a positive amount' using errcode = 'check_violation';
    end if;
    insert into public.payment_allocations (company_id, payment_id, invoice_id, amount)
    values (p_company_id, p_payment_id, v_invoice, v_amount);
  end loop;
end;
$$;
revoke all on function app.insert_allocations(uuid, uuid, jsonb) from public, anon;
grant execute on function app.insert_allocations(uuid, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Record a payment with its allocations (atomic, idempotent)
-- ---------------------------------------------------------------------------
create function public.record_client_payment(
  p_company_id uuid,
  p_client_id uuid,
  p_received_on date,
  p_amount numeric,
  p_currency text,
  p_method text,
  p_deposit_account_id uuid,
  p_submission_id uuid,
  p_exchange_rate numeric default null,
  p_reference text default null,
  p_notes text default null,
  p_allocations jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_submission_id is null then
    raise exception 'A submission id is required' using errcode = 'invalid_parameter_value';
  end if;
  -- Replay of an already-recorded submission: return the existing payment, change nothing.
  select id into v_id from public.client_payments where company_id = p_company_id and submission_id = p_submission_id;
  if found then
    return v_id;
  end if;

  insert into public.client_payments (company_id, client_id, received_on, amount, currency, exchange_rate, method,
                                      reference, deposit_account_id, notes, submission_id)
  values (p_company_id, p_client_id, p_received_on, p_amount, p_currency, p_exchange_rate, p_method,
          nullif(btrim(p_reference), ''), p_deposit_account_id, nullif(btrim(p_notes), ''), p_submission_id)
  returning id into v_id;

  perform app.insert_allocations(p_company_id, v_id, coalesce(p_allocations, '[]'::jsonb));
  return v_id;
end;
$$;
revoke all on function public.record_client_payment(uuid, uuid, date, numeric, text, text, uuid, uuid, numeric, text, text, jsonb) from public, anon;
grant execute on function public.record_client_payment(uuid, uuid, date, numeric, text, text, uuid, uuid, numeric, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Allocate a recorded payment's remaining credit (atomic)
-- ---------------------------------------------------------------------------
create function public.allocate_client_payment(p_payment_id uuid, p_allocations jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.client_payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  perform app.insert_allocations(v_company, p_payment_id, p_allocations);
end;
$$;
revoke all on function public.allocate_client_payment(uuid, jsonb) from public, anon;
grant execute on function public.allocate_client_payment(uuid, jsonb) to authenticated;
