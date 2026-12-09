-- Phase 5 (steps 1–3): client booking requests and shipment stakeholders.
--
-- Owner decision (2026-12-09): clients may now SUBMIT booking requests from
-- the portal. They still cannot create or edit shipments. Flow:
--   client submits  -> 'submitted'
--   staff picks up  -> 'in_review'   (handled_by = that staff member)
--   staff accepts   -> 'accepted'    (opens the shipment "case" in status booked)
--   staff declines  -> 'declined'    (reason shown to the client)
--   client cancels  -> 'cancelled'   (only before a decision)
--
-- Portal users have NO table access: they use the client-safe SECURITY DEFINER
-- portal_* functions below (same pattern as portal_list_shipments/invoices).
-- Staff read requests through RLS (shipments.view) and change them only via
-- the RPCs, which require shipments.manage_<direction>.

-- ===========================================================================
-- 1. Booking requests
-- ===========================================================================
create table public.booking_request_counters (
  company_id uuid not null references public.companies (id) on delete cascade,
  year       int  not null,
  last_value int  not null,
  primary key (company_id, year)
);

create table public.booking_requests (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies (id) on delete cascade,
  client_id         uuid not null,
  request_number    text not null default '',  -- assigned by trigger (BR-YYYY-NNNNN)
  status            text not null default 'submitted'
                      check (status in ('submitted', 'in_review', 'accepted', 'declined', 'cancelled')),
  direction         text not null check (direction in ('import', 'export')),
  load_type         text not null check (load_type in ('fcl', 'lcl')),
  commodity         text not null check (char_length(btrim(commodity)) between 2 and 300),
  container_size    text check (container_size is null or container_size in (
                      '20ft', '40ft', '40ft_hc', '20ft_reefer', '40ft_reefer', 'other')),
  container_count   integer check (container_count is null or container_count between 1 and 500),
  gross_weight_kg   numeric(14, 3) check (gross_weight_kg is null or gross_weight_kg >= 0),
  volume_cbm        numeric(12, 3) check (volume_cbm is null or volume_cbm >= 0),
  port_of_loading   text not null check (char_length(btrim(port_of_loading)) between 2 and 100),
  port_of_discharge text not null check (char_length(btrim(port_of_discharge)) between 2 and 100),
  final_destination text check (final_destination is null or char_length(final_destination) <= 150),
  preferred_date    date,
  cargo_address     text check (cargo_address is null or char_length(cargo_address) <= 300),
  client_notes      text check (client_notes is null or char_length(client_notes) <= 1000),
  submission_id     uuid,
  submitted_by      uuid references public.profiles (id) on delete set null,
  submitted_at      timestamptz not null default now(),
  handled_by        uuid references public.profiles (id) on delete set null,
  picked_up_at      timestamptz,
  decided_by        uuid references public.profiles (id) on delete set null,
  decided_at        timestamptz,
  decline_reason    text check (decline_reason is null or char_length(decline_reason) <= 500),
  cancelled_at      timestamptz,
  shipment_id       uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id),
  unique (company_id, request_number),
  unique (shipment_id),
  unique (submission_id),
  check ((status = 'accepted') = (shipment_id is not null)),
  check (status <> 'declined' or char_length(btrim(coalesce(decline_reason, ''))) >= 3)
);
comment on table public.booking_requests is
  'Booking requested by a client in the portal. Accepting it opens a shipment (the case). Changed only via RPCs.';
comment on column public.booking_requests.decline_reason is 'Shown to the client.';
create index booking_requests_company_status_idx on public.booking_requests (company_id, status, submitted_at desc);
create index booking_requests_client_idx on public.booking_requests (client_id);

create function app.booking_requests_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year int := extract(year from (now() at time zone 'Africa/Accra'))::int;
  v_next int;
begin
  insert into public.booking_request_counters as c (company_id, year, last_value)
  values (new.company_id, v_year, 1)
  on conflict (company_id, year) do update set last_value = c.last_value + 1
  returning c.last_value into v_next;
  new.request_number := 'BR-' || v_year || '-' || lpad(v_next::text, 5, '0');
  return new;
end;
$$;

create trigger booking_requests_assign_number
  before insert on public.booking_requests
  for each row execute function app.booking_requests_before_insert();
create trigger booking_requests_set_updated_at before update on public.booking_requests
  for each row execute function app.set_updated_at();
create trigger booking_requests_lock_company before update on public.booking_requests
  for each row execute function app.prevent_company_change();
create trigger booking_requests_audit after insert or update or delete on public.booking_requests
  for each row execute function app.audit_row_change();

-- Trimmed text or null.
create function app.clean_text(p text)
returns text
language sql
immutable
set search_path = ''
as $$ select nullif(btrim(p), '') $$;

-- ---------------------------------------------------------------------------
-- Portal: submit / list / cancel (own client records only)
-- ---------------------------------------------------------------------------
create function public.portal_submit_booking_request(
  p_client_id         uuid,
  p_direction         text,
  p_load_type         text,
  p_commodity         text,
  p_port_of_loading   text,
  p_port_of_discharge text,
  p_submission_id     uuid,
  p_container_size    text default null,
  p_container_count   integer default null,
  p_gross_weight_kg   numeric default null,
  p_volume_cbm        numeric default null,
  p_final_destination text default null,
  p_preferred_date    date default null,
  p_cargo_address     text default null,
  p_notes             text default null
)
returns table (id uuid, request_number text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_company uuid;
  v_row public.booking_requests;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null or p_client_id not in (select app.portal_client_ids()) then
    raise exception 'You can only request bookings for your own account' using errcode = 'insufficient_privilege';
  end if;
  select c.company_id into v_company from public.clients c where c.id = p_client_id and c.status = 'active';
  if v_company is null then
    raise exception 'This account is not active. Please contact the agency.' using errcode = 'check_violation';
  end if;
  if p_submission_id is null then
    raise exception 'A submission id is required' using errcode = 'invalid_parameter_value';
  end if;

  -- Idempotent: a repeated submission (double click, retry) returns the first request.
  select * into v_row from public.booking_requests b where b.submission_id = p_submission_id;
  if found then
    if v_row.submitted_by is distinct from v_uid then
      raise exception 'Duplicate submission' using errcode = 'unique_violation';
    end if;
    return query select v_row.id, v_row.request_number;
    return;
  end if;

  if p_preferred_date is not null and p_preferred_date < app.today_gh() then
    raise exception 'The preferred date cannot be in the past' using errcode = 'check_violation';
  end if;
  if p_load_type = 'fcl' and p_container_count is null then
    raise exception 'Enter how many containers you need' using errcode = 'check_violation';
  end if;

  insert into public.booking_requests (
    company_id, client_id, direction, load_type, commodity, container_size, container_count,
    gross_weight_kg, volume_cbm, port_of_loading, port_of_discharge, final_destination,
    preferred_date, cargo_address, client_notes, submission_id, submitted_by)
  values (
    v_company, p_client_id, p_direction, p_load_type, btrim(p_commodity), p_container_size, p_container_count,
    p_gross_weight_kg, p_volume_cbm, btrim(p_port_of_loading), btrim(p_port_of_discharge),
    app.clean_text(p_final_destination), p_preferred_date, app.clean_text(p_cargo_address),
    app.clean_text(p_notes), p_submission_id, v_uid)
  returning * into v_row;

  return query select v_row.id, v_row.request_number;
end;
$$;

create function public.portal_list_booking_requests()
returns table (
  id uuid, request_number text, client_id uuid, client_name text, status text,
  direction text, load_type text, commodity text, container_size text, container_count integer,
  gross_weight_kg numeric, volume_cbm numeric, port_of_loading text, port_of_discharge text,
  final_destination text, preferred_date date, cargo_address text, client_notes text,
  submitted_at timestamptz, decided_at timestamptz, cancelled_at timestamptz, decline_reason text,
  shipment_id uuid, shipment_reference text
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.request_number, b.client_id, c.name, b.status,
         b.direction, b.load_type, b.commodity, b.container_size, b.container_count,
         b.gross_weight_kg, b.volume_cbm, b.port_of_loading, b.port_of_discharge,
         b.final_destination, b.preferred_date, b.cargo_address, b.client_notes,
         b.submitted_at, b.decided_at, b.cancelled_at, b.decline_reason,
         b.shipment_id, s.reference
  from public.booking_requests b
  join public.clients c on c.id = b.client_id
  left join public.shipments s on s.id = b.shipment_id
  where b.client_id in (select app.portal_client_ids())
  order by b.submitted_at desc;
$$;

create function public.portal_cancel_booking_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.booking_requests;
begin
  select * into v_row from public.booking_requests b
  where b.id = p_request_id and b.client_id in (select app.portal_client_ids())
  for update;
  if not found then
    raise exception 'Booking request not found' using errcode = 'no_data_found';
  end if;
  if v_row.status not in ('submitted', 'in_review') then
    raise exception 'This request can no longer be cancelled' using errcode = 'check_violation';
  end if;
  update public.booking_requests
  set status = 'cancelled', cancelled_at = now()
  where id = p_request_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff: pick up / accept (opens the case) / decline
-- ---------------------------------------------------------------------------
create function app.lock_request_for_staff(p_request_id uuid)
returns public.booking_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.booking_requests;
begin
  select * into v_row from public.booking_requests b where b.id = p_request_id for update;
  if not found or not app.has_permission(v_row.company_id, 'shipments.view') then
    raise exception 'Booking request not found' using errcode = 'no_data_found';
  end if;
  if not app.can_manage_shipments(v_row.company_id, v_row.direction) then
    raise exception 'Your role cannot handle % bookings', v_row.direction using errcode = 'insufficient_privilege';
  end if;
  if v_row.status not in ('submitted', 'in_review') then
    raise exception 'This request has already been %', v_row.status using errcode = 'check_violation';
  end if;
  return v_row;
end;
$$;

create function public.pick_up_booking_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.lock_request_for_staff(p_request_id);
  update public.booking_requests
  set status = 'in_review', handled_by = (select auth.uid()), picked_up_at = now()
  where id = p_request_id;
end;
$$;

create function public.accept_booking_request(
  p_request_id        uuid,
  p_booking_reference text default null,
  p_shipping_line_id  uuid default null,
  p_assigned_to       uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.booking_requests;
  v_uid uuid := (select auth.uid());
  v_shipment uuid;
begin
  v_req := app.lock_request_for_staff(p_request_id);

  if p_shipping_line_id is not null and not exists (
       select 1 from public.shipping_lines l
       where l.id = p_shipping_line_id and l.company_id = v_req.company_id and l.is_active) then
    raise exception 'Choose an active shipping line of this company' using errcode = 'check_violation';
  end if;

  -- Shipment triggers assign the CFG reference, status 'booked', created_by,
  -- copy the milestone templates and check the client / assignee.
  insert into public.shipments (
    company_id, client_id, direction, load_type, commodity, gross_weight_kg, volume_cbm,
    port_of_loading, port_of_discharge, final_destination, shipment_date,
    booking_reference, shipping_line_id, assigned_to, internal_notes)
  values (
    v_req.company_id, v_req.client_id, v_req.direction, v_req.load_type, v_req.commodity,
    v_req.gross_weight_kg, v_req.volume_cbm, v_req.port_of_loading, v_req.port_of_discharge,
    v_req.final_destination, v_req.preferred_date,
    app.clean_text(p_booking_reference), p_shipping_line_id,
    coalesce(p_assigned_to, v_req.handled_by, v_uid),
    'Opened from client booking request ' || v_req.request_number || '.')
  returning id into v_shipment;

  update public.booking_requests
  set status = 'accepted', shipment_id = v_shipment, decided_by = v_uid, decided_at = now(),
      handled_by = coalesce(handled_by, v_uid), picked_up_at = coalesce(picked_up_at, now())
  where id = p_request_id;

  return v_shipment;
end;
$$;

create function public.decline_booking_request(p_request_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Give the client a reason (3 to 500 characters)' using errcode = 'check_violation';
  end if;
  perform app.lock_request_for_staff(p_request_id);
  update public.booking_requests
  set status = 'declined', decline_reason = btrim(p_reason), decided_by = (select auth.uid()), decided_at = now(),
      handled_by = coalesce(handled_by, (select auth.uid())), picked_up_at = coalesce(picked_up_at, now())
  where id = p_request_id;
end;
$$;

-- ===========================================================================
-- 2. Shipment stakeholders (shipper, consignee, haulier, depot …)
-- ===========================================================================
create table public.shipment_parties (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id) on delete cascade,
  shipment_id    uuid not null,
  role           text not null check (role in (
                   'shipper', 'consignee', 'notify_party', 'haulier', 'clearing_agent',
                   'depot', 'shipping_line', 'surveyor', 'other')),
  name           text not null check (char_length(btrim(name)) between 2 and 150),
  contact_person text check (contact_person is null or char_length(contact_person) <= 100),
  phone          text check (phone is null or char_length(phone) <= 40),
  email          text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  notes          text check (notes is null or char_length(notes) <= 300),
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade
);
comment on table public.shipment_parties is 'Stakeholders on a shipment case. Staff only; never shown in the client portal.';
create index shipment_parties_shipment_idx on public.shipment_parties (shipment_id);

create function app.shipment_parties_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shipment uuid := case when tg_op = 'DELETE' then old.shipment_id else new.shipment_id end;
begin
  if tg_op = 'UPDATE' and new.shipment_id is distinct from old.shipment_id then
    raise exception 'A stakeholder cannot be moved to another shipment' using errcode = 'integrity_constraint_violation';
  end if;
  if (select auth.uid()) is not null and exists (
       select 1 from public.shipments s where s.id = v_shipment and s.status in ('completed', 'cancelled')) then
    raise exception 'Completed or cancelled shipments cannot be edited' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger shipment_parties_guard
  before insert or update or delete on public.shipment_parties
  for each row execute function app.shipment_parties_guard();
create trigger shipment_parties_set_updated_at before update on public.shipment_parties
  for each row execute function app.set_updated_at();
create trigger shipment_parties_lock_company before update on public.shipment_parties
  for each row execute function app.prevent_company_change();
create trigger shipment_parties_audit after insert or update or delete on public.shipment_parties
  for each row execute function app.audit_row_change();

-- ===========================================================================
-- 3. Privileges and RLS
-- ===========================================================================
revoke all on function
  app.booking_requests_before_insert(), app.lock_request_for_staff(uuid), app.shipment_parties_guard()
from public, anon, authenticated;
revoke all on function app.clean_text(text) from public, anon;
grant execute on function app.clean_text(text) to authenticated, service_role;

revoke all on function
  public.portal_submit_booking_request(uuid, text, text, text, text, text, uuid, text, integer, numeric, numeric, text, date, text, text),
  public.portal_list_booking_requests(),
  public.portal_cancel_booking_request(uuid),
  public.pick_up_booking_request(uuid),
  public.accept_booking_request(uuid, text, uuid, uuid),
  public.decline_booking_request(uuid, text)
from public, anon;
grant execute on function
  public.portal_submit_booking_request(uuid, text, text, text, text, text, uuid, text, integer, numeric, numeric, text, date, text, text),
  public.portal_list_booking_requests(),
  public.portal_cancel_booking_request(uuid),
  public.pick_up_booking_request(uuid),
  public.accept_booking_request(uuid, text, uuid, uuid),
  public.decline_booking_request(uuid, text)
to authenticated;

alter table public.booking_request_counters enable row level security;
alter table public.booking_requests         enable row level security;
alter table public.shipment_parties         enable row level security;
revoke all on public.booking_request_counters, public.booking_requests, public.shipment_parties
from anon, authenticated;

-- Requests: staff read only (writes go through the RPCs above).
grant select on public.booking_requests to authenticated;
create policy booking_requests_select on public.booking_requests
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));

-- Stakeholders: shipment viewers read; managers of that shipment's direction write.
grant select, delete on public.shipment_parties to authenticated;
grant insert (company_id, shipment_id, role, name, contact_person, phone, email, notes) on public.shipment_parties to authenticated;
grant update (role, name, contact_person, phone, email, notes) on public.shipment_parties to authenticated;
create policy shipment_parties_select on public.shipment_parties
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy shipment_parties_insert on public.shipment_parties
  for insert to authenticated with check (app.can_manage_shipment(shipment_id));
create policy shipment_parties_update on public.shipment_parties
  for update to authenticated
  using (app.can_manage_shipment(shipment_id)) with check (app.can_manage_shipment(shipment_id));
create policy shipment_parties_delete on public.shipment_parties
  for delete to authenticated using (app.can_manage_shipment(shipment_id));
