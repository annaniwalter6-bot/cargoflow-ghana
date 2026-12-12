-- Email alerts (owner request 2026-12-10).
--
-- * Immediate: a new booking request (to staff who can manage that direction)
--   and containers recorded at the depot (to staff who manage documents,
--   except the person who recorded them). Database triggers queue an event;
--   the app claims queued events and emails them.
-- * Daily digest: containers whose free time is over or ends within 3 days
--   (shipment managers) and invoices overdue or due within 3 days (finance).
-- * Everyone can switch alerts off on their profile (profiles.email_alerts).
--
-- The claim and digest functions return staff email addresses, so they are
-- callable only with the alerts token (a long random secret held by the server
-- as CRON_SECRET; only its SHA-256 is stored here, in app.alert_tokens).

-- ---------------------------------------------------------------------------
-- 1. Preference
-- ---------------------------------------------------------------------------
alter table public.profiles add column email_alerts boolean not null default true;
comment on column public.profiles.email_alerts is 'Receive email alerts (booking requests, depot containers, daily digest).';
grant update (email_alerts) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Token
-- ---------------------------------------------------------------------------
create table app.alert_tokens (
  name       text primary key,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
comment on table app.alert_tokens is 'SHA-256 of the server-held secret that may claim alerts. Set per environment, never in a migration.';
revoke all on app.alert_tokens from public, anon, authenticated;

create function app.alert_token_ok(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(char_length(p_token), 0) >= 32
     and exists (select 1 from app.alert_tokens t where t.token_hash = app.token_hash(p_token));
$$;

-- ---------------------------------------------------------------------------
-- 3. Queue
-- ---------------------------------------------------------------------------
create table public.alert_events (
  id                 bigint generated always as identity primary key,
  company_id         uuid not null references public.companies (id) on delete cascade,
  kind               text not null check (kind in ('booking_request', 'depot_container')),
  booking_request_id uuid references public.booking_requests (id) on delete cascade,
  shipment_id        uuid references public.shipments (id) on delete cascade,
  container_id       uuid references public.containers (id) on delete cascade,
  actor_id           uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  claimed_at         timestamptz
);
create index alert_events_unclaimed_idx on public.alert_events (created_at) where claimed_at is null;
comment on table public.alert_events is 'Queued email alerts. No client access: written by triggers, claimed with the alerts token.';
alter table public.alert_events enable row level security;
revoke all on public.alert_events from public, anon, authenticated;

create function app.queue_booking_request_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.alert_events (company_id, kind, booking_request_id, actor_id)
  values (new.company_id, 'booking_request', new.id, (select auth.uid()));
  return null;
end;
$$;
create trigger booking_requests_alert after insert on public.booking_requests
  for each row execute function app.queue_booking_request_alert();

create function app.queue_depot_container_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.alert_events (company_id, kind, shipment_id, container_id, actor_id)
  values (new.company_id, 'depot_container', new.shipment_id, new.container_id, (select auth.uid()));
  return null;
end;
$$;
create trigger shipment_containers_alert after insert on public.shipment_containers
  for each row execute function app.queue_depot_container_alert();

-- ---------------------------------------------------------------------------
-- 4. Recipients: active members of an active company whose role holds a permission
-- ---------------------------------------------------------------------------
create function app.alert_recipients(p_company_id uuid, p_permissions text[], p_except uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('email', p.email, 'name', p.full_name) order by p.full_name, p.email), '[]'::jsonb)
  from (
    select distinct pr.id, pr.email, pr.full_name
    from public.company_members m
    join public.companies c on c.id = m.company_id and c.status = 'active'
    join public.profiles pr on pr.id = m.user_id and pr.is_active and pr.email_alerts and pr.email <> ''
    join public.role_permissions rp on rp.role_id = m.role_id and rp.permission_key = any (p_permissions)
    where m.company_id = p_company_id
      and m.status = 'active'
      and (p_except is null or m.user_id <> p_except)
  ) p;
$$;

-- ---------------------------------------------------------------------------
-- 5. Claim queued alerts (each event is returned once)
-- ---------------------------------------------------------------------------
create function public.claim_alerts(p_token text)
returns table (kind text, company_id uuid, company_name text, recipients jsonb, details jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ids bigint[];
begin
  if not app.alert_token_ok(p_token) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;

  select coalesce(array_agg(x.id), '{}') into v_ids
  from (
    select e.id from public.alert_events e
    where e.claimed_at is null and e.created_at > now() - interval '2 days'
    order by e.id
    for update skip locked
    limit 500
  ) x;
  if cardinality(v_ids) = 0 then
    return;
  end if;
  update public.alert_events e set claimed_at = now() where e.id = any (v_ids);

  -- New booking requests: one email per request.
  return query
  select 'booking_request'::text, br.company_id, co.name,
         app.alert_recipients(br.company_id,
           array[case br.direction when 'import' then 'shipments.manage_import' else 'shipments.manage_export' end]),
         jsonb_build_object(
           'booking_request_id', br.id, 'request_number', br.request_number, 'client_name', cl.name,
           'direction', br.direction, 'load_type', br.load_type, 'commodity', br.commodity,
           'port_of_loading', br.port_of_loading, 'port_of_discharge', br.port_of_discharge,
           'container_count', br.container_count, 'container_size', br.container_size,
           'preferred_date', br.preferred_date)
  from public.alert_events e
  join public.booking_requests br on br.id = e.booking_request_id
  join public.companies co on co.id = br.company_id
  join public.clients cl on cl.id = br.client_id
  where e.id = any (v_ids) and e.kind = 'booking_request' and br.status in ('submitted', 'in_review');

  -- Depot containers: one email per shipment and person who recorded them.
  return query
  select 'depot_container'::text, s.company_id, co.name,
         app.alert_recipients(s.company_id, array['documents.manage'], e.actor_id),
         jsonb_build_object(
           'shipment_id', s.id, 'reference', s.reference, 'client_name', cl.name, 'direction', s.direction,
           'commodity', s.commodity, 'booking_reference', s.booking_reference,
           'recorded_by', coalesce(nullif(pr.full_name, ''), pr.email),
           'containers', jsonb_agg(jsonb_build_object('number', ct.container_number, 'size', ct.size_type, 'seal', sc.seal_number)
                                   order by ct.container_number))
  from public.alert_events e
  join public.shipments s on s.id = e.shipment_id
  join public.companies co on co.id = s.company_id
  join public.clients cl on cl.id = s.client_id
  join public.containers ct on ct.id = e.container_id
  left join public.shipment_containers sc on sc.shipment_id = e.shipment_id and sc.container_id = e.container_id
  left join public.profiles pr on pr.id = e.actor_id
  where e.id = any (v_ids) and e.kind = 'depot_container'
  group by s.id, s.company_id, co.name, cl.name, e.actor_id, pr.full_name, pr.email;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Daily digest: one row per recipient with something to act on
-- ---------------------------------------------------------------------------
create function public.daily_alert_digest(p_token text)
returns table (company_id uuid, company_name text, email text, full_name text, containers jsonb, invoices jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := app.today_gh();
begin
  if not app.alert_token_ok(p_token) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  return query
  with ctr as (
    select t.company_id, t.direction,
           jsonb_build_object(
             'shipment_id', t.shipment_id, 'reference', t.reference, 'container', t.container_number,
             'kind', case when t.demurrage_state in ('overdue', 'due_soon') then 'Demurrage' else 'Detention' end,
             'state', case when 'overdue' in (t.demurrage_state, t.detention_state) then 'overdue' else 'due_soon' end,
             'free_until', case when t.demurrage_state in ('overdue', 'due_soon') then t.demurrage_free_until else t.detention_free_until end,
             'days_over', greatest(coalesce(t.demurrage_days, 0), coalesce(t.detention_days, 0))) as item
    from public.shipment_container_tracking t
    where t.shipment_status in ('booked', 'in_progress', 'on_hold')
      and (t.demurrage_state in ('overdue', 'due_soon') or t.detention_state in ('overdue', 'due_soon'))
  ),
  inv as (
    select i.company_id,
           jsonb_build_object(
             'invoice_id', i.id, 'number', i.invoice_number, 'client', cl.name, 'currency', i.currency::text,
             'balance', i.balance_due, 'due_date', i.due_date,
             'state', case when i.due_date < v_today then 'overdue' else 'due_soon' end) as item
    from public.invoices i
    join public.clients cl on cl.id = i.client_id
    where i.status in ('issued', 'partially_paid') and i.balance_due > 0
      and i.due_date is not null and i.due_date <= v_today + 3
  ),
  people as (
    select distinct m.company_id, pr.id as user_id, pr.email, pr.full_name, m.role_id
    from public.company_members m
    join public.companies co on co.id = m.company_id and co.status = 'active'
    join public.profiles pr on pr.id = m.user_id and pr.is_active and pr.email_alerts and pr.email <> ''
    where m.status = 'active'
  ),
  per_person as (
    select p.company_id, p.email, p.full_name,
           (select jsonb_agg(c.item order by c.item ->> 'state' desc, c.item ->> 'free_until')
              from ctr c
             where c.company_id = p.company_id
               and exists (select 1 from public.role_permissions rp where rp.role_id = p.role_id
                             and rp.permission_key = case c.direction when 'import' then 'shipments.manage_import' else 'shipments.manage_export' end)) as containers,
           (select jsonb_agg(v.item order by v.item ->> 'due_date')
              from inv v
             where v.company_id = p.company_id
               and exists (select 1 from public.role_permissions rp where rp.role_id = p.role_id and rp.permission_key = 'finance.view')) as invoices
    from people p
  )
  select pp.company_id, co.name, pp.email, pp.full_name, coalesce(pp.containers, '[]'::jsonb), coalesce(pp.invoices, '[]'::jsonb)
  from per_person pp
  join public.companies co on co.id = pp.company_id
  where pp.containers is not null or pp.invoices is not null
  order by co.name, pp.email;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Privileges: the token is the only gate for these two functions
-- ---------------------------------------------------------------------------
revoke all on function app.alert_token_ok(text), app.alert_recipients(uuid, text[], uuid),
  app.queue_booking_request_alert(), app.queue_depot_container_alert() from public, anon, authenticated;
revoke all on function public.claim_alerts(text), public.daily_alert_digest(text) from public;
grant execute on function public.claim_alerts(text), public.daily_alert_digest(text) to anon, authenticated;
