-- CargoFlow Ghana — Phase 2, migration B: shipments, status history, containers.
--
-- Owner decisions (2026-12-08):
--   * sea freight only (FCL / LCL) for now — `mode` is extensible;
--   * a booking is a shipment in its first status, 'booked';
--   * references are gap-free per company / direction / year: IMP-2026-00001;
--   * import officers manage imports only, export officers exports only
--     (permissions shipments.manage_import / shipments.manage_export).
--
-- Security model: RLS on every table; tenant ids and references are set by
-- triggers, never trusted from the client; status changes go through
-- public.change_shipment_status(); status history is append-only; every
-- change is audited. Portal (client) users never read these tables directly:
-- they use public.portal_list_shipments(), which returns client-safe columns.

-- ===========================================================================
-- 1. Shared definitions
-- ===========================================================================

-- Ordered milestones per direction. 'cancelled' is handled separately.
create function app.shipment_status_sequence(p_direction text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_direction
    when 'import' then array['booked', 'in_transit', 'arrived', 'customs_clearance', 'released', 'delivered', 'closed']
    when 'export' then array['booked', 'cargo_received', 'customs_clearance', 'loaded', 'in_transit', 'arrived', 'closed']
  end;
$$;

-- Statuses from which a shipment may still be cancelled (before cargo moves).
create function app.shipment_cancellable_statuses(p_direction text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_direction
    when 'import' then array['booked']
    when 'export' then array['booked', 'cargo_received']
  end;
$$;

-- Transition rule: any forward move; one step back (correction, note
-- required — enforced by the caller/trigger); cancel only from
-- cancellable statuses; 'closed' and 'cancelled' are final.
create function app.shipment_transition_kind(p_direction text, p_from text, p_to text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_seq text[] := app.shipment_status_sequence(p_direction);
  v_from int := array_position(v_seq, p_from);
  v_to int := array_position(v_seq, p_to);
begin
  if v_seq is null or p_from is null or p_to is null or p_from = p_to then
    return 'invalid';
  end if;
  if p_from in ('closed', 'cancelled') then
    return 'invalid';
  end if;
  if p_to = 'cancelled' then
    return case when p_from = any (app.shipment_cancellable_statuses(p_direction)) then 'cancel' else 'invalid' end;
  end if;
  if v_from is null or v_to is null then
    return 'invalid';
  end if;
  if v_to > v_from then
    return 'forward';
  end if;
  if v_to = v_from - 1 then
    return 'back';
  end if;
  return 'invalid';
end;
$$;

-- ISO 6346 container number (owner code + U/J/Z + 6-digit serial + check digit).
create function app.is_valid_container_number(p_number text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  v_values constant int[] := array[10,12,13,14,15,16,17,18,19,20,21,23,24,25,26,27,28,29,30,31,32,34,35,36,37,38];
  v_sum int := 0;
  v_char text;
  v_val int;
begin
  if p_number is null or p_number !~ '^[A-Z]{3}[UJZ][0-9]{7}$' then
    return false;
  end if;
  for i in 1..10 loop
    v_char := substr(p_number, i, 1);
    if i <= 4 then
      v_val := v_values[strpos(v_letters, v_char)];
    else
      v_val := v_char::int;
    end if;
    v_sum := v_sum + v_val * (2 ^ (i - 1))::int;
  end loop;
  return (v_sum % 11) % 10 = substr(p_number, 11, 1)::int;
end;
$$;

-- Can the caller manage shipments of this direction in this company?
create function app.can_manage_shipments(p_company_id uuid, p_direction text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_direction in ('import', 'export')
     and app.has_permission(p_company_id, 'shipments.manage_' || p_direction);
$$;

-- ===========================================================================
-- 2. Tables
-- ===========================================================================
create table public.shipments (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies (id) on delete cascade,
  client_id         uuid not null,
  reference         text not null,
  direction         text not null check (direction in ('import', 'export')),
  mode              text not null default 'sea' check (mode in ('sea')),
  load_type         text not null check (load_type in ('fcl', 'lcl')),
  status            text not null default 'booked' check (status in (
                      'booked', 'cargo_received', 'in_transit', 'arrived', 'customs_clearance',
                      'released', 'loaded', 'delivered', 'closed', 'cancelled')),
  incoterm          text check (incoterm is null or incoterm in (
                      'EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP')),
  port_of_loading   text check (port_of_loading is null or char_length(port_of_loading) <= 100),
  port_of_discharge text check (port_of_discharge is null or char_length(port_of_discharge) <= 100),
  vessel_name       text check (vessel_name is null or char_length(vessel_name) <= 100),
  voyage_number     text check (voyage_number is null or char_length(voyage_number) <= 40),
  bill_of_lading_no text check (bill_of_lading_no is null or char_length(bill_of_lading_no) <= 60),
  etd               date,
  eta               date,
  ata               date,
  cargo_description text check (cargo_description is null or char_length(cargo_description) <= 1000),
  gross_weight_kg   numeric(14, 3) check (gross_weight_kg is null or gross_weight_kg >= 0),
  volume_cbm        numeric(12, 3) check (volume_cbm is null or volume_cbm >= 0),
  package_count     integer check (package_count is null or package_count >= 0),
  assigned_to       uuid references public.profiles (id) on delete set null,
  internal_notes    text check (internal_notes is null or char_length(internal_notes) <= 2000),
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id),
  unique (company_id, reference),
  unique (id, company_id),
  check (etd is null or eta is null or eta >= etd)
);
comment on table public.shipments is
  'Sea shipment file (import or export). A booking is a shipment in status booked.';
comment on column public.shipments.internal_notes is 'Staff-only. Never returned to the client portal.';
create index shipments_company_status_idx on public.shipments (company_id, status);
create index shipments_company_created_idx on public.shipments (company_id, created_at desc);
create index shipments_client_idx on public.shipments (client_id);

-- Gap-free reference counters. Only touched by the SECURITY DEFINER trigger.
create table public.shipment_reference_counters (
  company_id uuid not null references public.companies (id) on delete cascade,
  direction  text not null check (direction in ('import', 'export')),
  year       int  not null check (year between 2000 and 2999),
  last_value int  not null default 0,
  primary key (company_id, direction, year)
);

create table public.shipment_status_events (
  id          bigint generated always as identity primary key,
  company_id  uuid not null,
  shipment_id uuid not null,
  from_status text,
  to_status   text not null,
  note        text check (note is null or char_length(note) <= 500),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade
);
comment on table public.shipment_status_events is 'Append-only status history, written by trigger only.';
create index shipment_status_events_shipment_idx on public.shipment_status_events (shipment_id, created_at);

create table public.containers (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null,
  shipment_id       uuid not null,
  container_number  text not null check (app.is_valid_container_number(container_number)),
  size_type         text not null check (size_type in (
                      '20GP', '40GP', '40HC', '45HC', '20RF', '40RF', '20OT', '40OT', '20FR', '40FR', '20TK')),
  seal_number       text check (seal_number is null or char_length(seal_number) <= 40),
  free_days         smallint check (free_days is null or free_days between 0 and 120),
  discharged_on     date,
  gate_out_on       date,
  empty_returned_on date,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  unique (shipment_id, container_number),
  check (gate_out_on is null or discharged_on is null or gate_out_on >= discharged_on),
  check (empty_returned_on is null or gate_out_on is null or empty_returned_on >= gate_out_on)
);
comment on column public.containers.container_number is 'ISO 6346, check digit validated.';
create index containers_shipment_idx on public.containers (shipment_id);

-- Can the caller manage this existing shipment? (Defined after the table:
-- SQL functions are validated at creation.) Used by container policies.
create function app.can_manage_shipment(p_shipment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shipments s
    where s.id = p_shipment_id
      and app.can_manage_shipments(s.company_id, s.direction)
  );
$$;

-- ===========================================================================
-- 3. Triggers: references, integrity, status history
-- ===========================================================================

-- Assigns the gap-free reference and the initial state. The counter row is
-- locked by the upsert until the inserting transaction ends, so concurrent
-- inserts serialise and a rolled-back insert also rolls back its number.
create function app.shipments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year int := extract(year from (now() at time zone 'Africa/Accra'))::int;
  v_next int;
begin
  insert into public.shipment_reference_counters as c (company_id, direction, year, last_value)
  values (new.company_id, new.direction, v_year, 1)
  on conflict (company_id, direction, year) do update set last_value = c.last_value + 1
  returning c.last_value into v_next;

  new.reference := case new.direction when 'import' then 'IMP' else 'EXP' end
    || '-' || v_year || '-' || lpad(v_next::text, 5, '0');
  new.status := 'booked';
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger shipments_assign_reference
  before insert on public.shipments
  for each row execute function app.shipments_before_insert();

-- Immutable identity fields, client changes only while booked, valid
-- status transitions (also for privileged callers), active client, assignee
-- must be an active member of the same company. SECURITY DEFINER so these
-- lookups are not hidden by the caller's RLS (they only read, never leak).
create function app.shipments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  if tg_op = 'UPDATE' then
    if new.reference is distinct from old.reference
       or new.direction is distinct from old.direction
       or new.mode is distinct from old.mode
       or new.created_by is distinct from old.created_by then
      raise exception 'reference, direction, mode and created_by cannot be changed'
        using errcode = 'integrity_constraint_violation';
    end if;
    if new.client_id is distinct from old.client_id and old.status <> 'booked' then
      raise exception 'The client can only be changed while the shipment is booked'
        using errcode = 'check_violation';
    end if;
    if new.status is distinct from old.status then
      v_kind := app.shipment_transition_kind(new.direction, old.status, new.status);
      if v_kind = 'invalid' then
        raise exception 'Status cannot change from % to %', old.status, new.status
          using errcode = 'check_violation';
      end if;
      if v_kind = 'back' and coalesce(btrim(current_setting('app.status_note', true)), '') = '' then
        raise exception 'A note is required when moving a shipment back a step'
          using errcode = 'check_violation';
      end if;
    elsif old.status in ('closed', 'cancelled') then
      raise exception 'Closed or cancelled shipments cannot be edited'
        using errcode = 'check_violation';
    end if;
  end if;

  if (tg_op = 'INSERT' or new.client_id is distinct from old.client_id)
     and not exists (
       select 1 from public.clients c
       where c.id = new.client_id and c.company_id = new.company_id and c.status = 'active'
     ) then
    raise exception 'Shipments can only be booked for an active client of this company'
      using errcode = 'check_violation';
  end if;

  if new.assigned_to is not null
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and not exists (
       select 1 from public.company_members m
       where m.company_id = new.company_id and m.user_id = new.assigned_to and m.status = 'active'
     ) then
    raise exception 'The assignee must be an active member of this company'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger shipments_guard
  before insert or update on public.shipments
  for each row execute function app.shipments_guard();

-- Writes status history (initial 'booked' and every change).
create function app.shipments_record_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.shipment_status_events (company_id, shipment_id, from_status, to_status, note, created_by)
    values (
      new.company_id,
      new.id,
      case when tg_op = 'UPDATE' then old.status end,
      new.status,
      nullif(btrim(left(coalesce(current_setting('app.status_note', true), ''), 500)), ''),
      (select auth.uid())
    );
  end if;
  return null;
end;
$$;

create trigger shipments_record_status
  after insert or update of status on public.shipments
  for each row execute function app.shipments_record_status();

-- Status history is append-only. Deletion is only allowed as part of a
-- cascade (parent shipment already gone, e.g. company removal).
create function app.block_status_event_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.shipments where id = old.shipment_id) then
    return old;
  end if;
  raise exception 'Shipment status history is append-only' using errcode = 'insufficient_privilege';
end;
$$;

create trigger shipment_status_events_append_only
  before update or delete on public.shipment_status_events
  for each row execute function app.block_status_event_mutation();

-- Containers: stamp creator; parent shipment must still be editable.
create function app.containers_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select status into v_status from public.shipments where id = coalesce(new.shipment_id, old.shipment_id);
  if v_status in ('closed', 'cancelled') then
    raise exception 'Containers of closed or cancelled shipments cannot be changed'
      using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' and (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;
  if tg_op = 'UPDATE' and (new.shipment_id is distinct from old.shipment_id or new.created_by is distinct from old.created_by) then
    raise exception 'shipment_id and created_by cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger containers_guard
  before insert or update or delete on public.containers
  for each row execute function app.containers_guard();

-- Generic Phase 1 triggers: updated_at, immutable company_id, audit.
create trigger shipments_set_updated_at before update on public.shipments
  for each row execute function app.set_updated_at();
create trigger containers_set_updated_at before update on public.containers
  for each row execute function app.set_updated_at();
create trigger shipments_lock_company before update on public.shipments
  for each row execute function app.prevent_company_change();
create trigger containers_lock_company before update on public.containers
  for each row execute function app.prevent_company_change();
create trigger shipments_audit after insert or update or delete on public.shipments
  for each row execute function app.audit_row_change();
create trigger containers_audit after insert or update or delete on public.containers
  for each row execute function app.audit_row_change();

-- ===========================================================================
-- 4. Status change RPC (the only way the app changes status)
-- ===========================================================================
create function public.change_shipment_status(p_shipment_id uuid, p_to_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ship public.shipments;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'Note is too long' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_ship from public.shipments where id = p_shipment_id for update;
  -- Same answer for "does not exist" and "not yours": no existence leaks.
  if not found or not app.can_manage_shipments(v_ship.company_id, v_ship.direction) then
    raise exception 'Shipment not found or not permitted' using errcode = 'insufficient_privilege';
  end if;

  perform set_config('app.status_note', coalesce(p_note, ''), true);
  update public.shipments set status = p_to_status where id = p_shipment_id;
  perform set_config('app.status_note', '', true);
end;
$$;

revoke all on function public.change_shipment_status(uuid, text, text) from public, anon;
grant execute on function public.change_shipment_status(uuid, text, text) to authenticated;

-- ===========================================================================
-- 5. Client portal: client-safe, read-only view of the caller's shipments
-- ===========================================================================
create function public.portal_list_shipments()
returns table (
  id uuid,
  client_id uuid,
  reference text,
  direction text,
  load_type text,
  status text,
  port_of_loading text,
  port_of_discharge text,
  vessel_name text,
  voyage_number text,
  bill_of_lading_no text,
  etd date,
  eta date,
  ata date,
  cargo_description text,
  package_count integer,
  container_count bigint,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.client_id, s.reference, s.direction, s.load_type, s.status,
         s.port_of_loading, s.port_of_discharge, s.vessel_name, s.voyage_number, s.bill_of_lading_no,
         s.etd, s.eta, s.ata, s.cargo_description, s.package_count,
         (select count(*) from public.containers c where c.shipment_id = s.id),
         s.updated_at
  from public.shipments s
  where s.client_id in (select app.portal_client_ids())
    and s.status <> 'cancelled'
  order by s.created_at desc;
$$;

revoke all on function public.portal_list_shipments() from public, anon;
grant execute on function public.portal_list_shipments() to authenticated;

-- ===========================================================================
-- 6. Privileges and RLS
-- ===========================================================================
revoke all on function
  app.shipment_status_sequence(text),
  app.shipment_cancellable_statuses(text),
  app.shipment_transition_kind(text, text, text),
  app.is_valid_container_number(text),
  app.can_manage_shipments(uuid, text),
  app.can_manage_shipment(uuid),
  app.shipments_before_insert(),
  app.shipments_guard(),
  app.shipments_record_status(),
  app.block_status_event_mutation(),
  app.containers_guard()
from public, anon;
grant execute on function
  app.shipment_status_sequence(text),
  app.shipment_cancellable_statuses(text),
  app.shipment_transition_kind(text, text, text),
  app.is_valid_container_number(text),
  app.can_manage_shipments(uuid, text),
  app.can_manage_shipment(uuid)
to authenticated, service_role;

alter table public.shipments                   enable row level security;
alter table public.shipment_reference_counters enable row level security;
alter table public.shipment_status_events      enable row level security;
alter table public.containers                  enable row level security;

revoke all on public.shipments, public.shipment_reference_counters,
  public.shipment_status_events, public.containers from anon, authenticated;

-- Column-level grants: reference/status/created_by are never client-writable;
-- direction/mode/company are fixed at insert.
grant select on public.shipments to authenticated;
grant insert (company_id, client_id, direction, load_type, incoterm, port_of_loading, port_of_discharge,
  vessel_name, voyage_number, bill_of_lading_no, etd, eta, ata, cargo_description, gross_weight_kg,
  volume_cbm, package_count, assigned_to, internal_notes) on public.shipments to authenticated;
grant update (client_id, load_type, incoterm, port_of_loading, port_of_discharge, vessel_name,
  voyage_number, bill_of_lading_no, etd, eta, ata, cargo_description, gross_weight_kg, volume_cbm,
  package_count, assigned_to, internal_notes) on public.shipments to authenticated;

grant select on public.shipment_status_events to authenticated;

grant select, delete on public.containers to authenticated;
grant insert (company_id, shipment_id, container_number, size_type, seal_number, free_days,
  discharged_on, gate_out_on, empty_returned_on) on public.containers to authenticated;
grant update (container_number, size_type, seal_number, free_days, discharged_on, gate_out_on,
  empty_returned_on) on public.containers to authenticated;

-- shipments
create policy shipments_select on public.shipments
  for select to authenticated
  using (app.has_permission(company_id, 'shipments.view'));

create policy shipments_insert on public.shipments
  for insert to authenticated
  with check (app.can_manage_shipments(company_id, direction));

create policy shipments_update on public.shipments
  for update to authenticated
  using (app.can_manage_shipments(company_id, direction))
  with check (app.can_manage_shipments(company_id, direction));
-- No delete policy: shipments are cancelled, never deleted.

-- status history: readable with shipments.view; no write policies.
create policy shipment_status_events_select on public.shipment_status_events
  for select to authenticated
  using (app.has_permission(company_id, 'shipments.view'));

-- containers
create policy containers_select on public.containers
  for select to authenticated
  using (app.has_permission(company_id, 'shipments.view'));

create policy containers_insert on public.containers
  for insert to authenticated
  with check (app.can_manage_shipment(shipment_id));

create policy containers_update on public.containers
  for update to authenticated
  using (app.can_manage_shipment(shipment_id))
  with check (app.can_manage_shipment(shipment_id));

create policy containers_delete on public.containers
  for delete to authenticated
  using (app.can_manage_shipment(shipment_id));

-- shipment_reference_counters: RLS on, no policies, no grants (trigger only).
