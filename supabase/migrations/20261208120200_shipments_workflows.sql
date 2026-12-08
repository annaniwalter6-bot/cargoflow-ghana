-- CargoFlow Ghana — Phase 2, migration C: shipments, operational status,
-- configurable milestone workflows and their history.
--
-- Owner decisions (2026-12-08): references CFG-IMP-YYYY-NNNNN / CFG-EXP-YYYY-NNNNN
-- (gap-free per company/direction/year); status Booked → In progress ⇄ On hold
-- → Completed, or Cancelled; a booking is a shipment in status Booked;
-- direction-scoped management rights.

-- ===========================================================================
-- 1. Shipments
-- ===========================================================================
create table public.shipments (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id) on delete cascade,
  client_id          uuid not null,
  reference          text not null default '',  -- always assigned by trigger (CFG-IMP/EXP-YYYY-NNNNN)
  direction          text not null check (direction in ('import', 'export')),
  mode               text not null default 'sea' check (mode in ('sea')),
  load_type          text not null check (load_type in ('fcl', 'lcl')),
  status             text not null default 'booked'
                       check (status in ('booked', 'in_progress', 'on_hold', 'completed', 'cancelled')),
  priority           text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  booking_reference  text check (booking_reference is null or char_length(booking_reference) <= 60),
  commodity          text not null check (char_length(btrim(commodity)) between 2 and 300),
  quantity           integer check (quantity is null or quantity >= 0),
  quantity_unit      text check (quantity_unit is null or quantity_unit in (
                       'packages', 'cartons', 'pallets', 'bags', 'drums', 'pieces', 'units', 'bales', 'crates', 'rolls')),
  gross_weight_kg    numeric(14, 3) check (gross_weight_kg is null or gross_weight_kg >= 0),
  volume_cbm         numeric(12, 3) check (volume_cbm is null or volume_cbm >= 0),
  shipping_line_id   uuid,
  vessel_schedule_id uuid,
  vessel_name        text check (vessel_name is null or char_length(vessel_name) <= 100),
  voyage_number      text check (voyage_number is null or char_length(voyage_number) <= 40),
  port_of_loading    text check (port_of_loading is null or char_length(port_of_loading) <= 100),
  port_of_discharge  text check (port_of_discharge is null or char_length(port_of_discharge) <= 100),
  final_destination  text check (final_destination is null or char_length(final_destination) <= 150),
  shipment_date      date,
  etd                date,
  eta                date,
  ata                date,
  incoterm           text check (incoterm is null or incoterm in (
                       'EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP')),
  bill_of_lading_no  text check (bill_of_lading_no is null or char_length(bill_of_lading_no) <= 60),
  assigned_to        uuid references public.profiles (id) on delete set null,
  internal_notes     text check (internal_notes is null or char_length(internal_notes) <= 2000),
  completed_at       timestamptz,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (client_id, company_id) references public.clients (id, company_id),
  foreign key (shipping_line_id, company_id) references public.shipping_lines (id, company_id),
  unique (company_id, reference),
  unique (id, company_id),
  check (etd is null or eta is null or eta >= etd)
);
comment on table public.shipments is 'Sea shipment file (import or export). A booking is a shipment in status booked.';
comment on column public.shipments.booking_reference is 'Shipping line booking number.';
comment on column public.shipments.internal_notes is 'Staff-only. Never returned to the client portal.';
create index shipments_company_status_idx on public.shipments (company_id, status, direction);
create index shipments_company_created_idx on public.shipments (company_id, created_at desc);
create index shipments_client_idx on public.shipments (client_id);
create index shipments_assigned_idx on public.shipments (assigned_to);

-- Gap-free reference counters (only touched by the SECURITY DEFINER trigger).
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

-- ===========================================================================
-- 2. Milestone workflows
-- ===========================================================================
create table public.milestone_templates (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  direction   text not null check (direction in ('import', 'export')),
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  description text check (description is null or char_length(description) <= 300),
  sort_order  int not null default 100 check (sort_order between 0 and 10000),
  is_required boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, company_id)
);
comment on column public.milestone_templates.is_required is
  'Required milestones must be completed before a shipment can be completed; optional ones can be marked not applicable.';
create unique index milestone_templates_name_uidx on public.milestone_templates (company_id, direction, lower(name));

create table public.shipment_milestones (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null,
  shipment_id    uuid not null,
  template_id    uuid references public.milestone_templates (id),
  name           text not null check (char_length(btrim(name)) between 2 and 120),
  description    text check (description is null or char_length(description) <= 300),
  sort_order     int not null default 100 check (sort_order between 0 and 10000),
  is_required    boolean not null default false,
  status         text not null default 'pending'
                   check (status in ('pending', 'in_progress', 'completed', 'not_applicable')),
  responsible_id uuid references public.profiles (id) on delete set null,
  due_on         date,
  started_at     timestamptz,
  completed_at   timestamptz,
  completed_by   uuid references public.profiles (id) on delete set null,
  notes          text check (notes is null or char_length(notes) <= 1000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  unique (id, company_id)
);
create index shipment_milestones_shipment_idx on public.shipment_milestones (shipment_id, sort_order);
create index shipment_milestones_responsible_idx on public.shipment_milestones (responsible_id) where status in ('pending', 'in_progress');

create table public.shipment_milestone_events (
  id             bigint generated always as identity primary key,
  company_id     uuid not null,
  shipment_id    uuid not null,
  milestone_id   uuid not null,
  from_status    text,
  to_status      text not null,
  responsible_id uuid,
  note           text check (note is null or char_length(note) <= 1000),
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (milestone_id, company_id) references public.shipment_milestones (id, company_id) on delete cascade
);
comment on table public.shipment_milestone_events is 'Append-only milestone completion history, written by trigger only.';
create index shipment_milestone_events_shipment_idx on public.shipment_milestone_events (shipment_id, created_at);

-- Default templates (companies can change them; managers with workflows.manage).
create function app.seed_milestone_templates(p_company_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.milestone_templates (company_id, direction, name, sort_order, is_required)
  select p_company_id, v.direction, v.name, v.sort_order, v.is_required
  from (values
    ('import', 'Booking confirmed', 10, true),
    ('import', 'Shipping documents received (B/L, invoice, packing list)', 20, true),
    ('import', 'Vessel departed origin', 30, false),
    ('import', 'Vessel arrived at port', 40, false),
    ('import', 'ICUMS declaration lodged', 50, true),
    ('import', 'Duty assessed and paid', 60, false),
    ('import', 'Customs release obtained', 70, true),
    ('import', 'Delivery order obtained', 80, false),
    ('import', 'Container cleared out of port', 90, false),
    ('import', 'Cargo delivered to consignee', 100, true),
    ('import', 'Empty container returned', 110, false),
    ('export', 'Booking confirmed with shipping line', 10, true),
    ('export', 'Empty container collected', 20, false),
    ('export', 'Stuffing completed', 30, false),
    ('export', 'Export declaration lodged (ICUMS)', 40, true),
    ('export', 'Customs clearance obtained', 50, true),
    ('export', 'Terminal gate-in', 60, false),
    ('export', 'Loaded on vessel', 70, true),
    ('export', 'Vessel departed', 80, false),
    ('export', 'Bill of lading issued', 90, true),
    ('export', 'Shipping documents sent to client', 100, false)
  ) as v(direction, name, sort_order, is_required)
  on conflict do nothing;
$$;
revoke all on function app.seed_milestone_templates(uuid) from public, anon, authenticated;

-- Extend the Phase 1 company defaults with milestone templates.
create or replace function app.seed_company_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.system_settings (company_id, key, value) values
    (new.id, 'currency', jsonb_build_object('base', new.base_currency, 'supported', jsonb_build_array('GHS', 'USD'))),
    (new.id, 'locale', jsonb_build_object('timezone', 'Africa/Accra', 'country', 'GH'))
  on conflict (company_id, key) do nothing;
  perform app.seed_milestone_templates(new.id);
  return new;
end;
$$;

-- Backfill companies created before this migration.
select app.seed_milestone_templates(id) from public.companies;

-- ===========================================================================
-- 3. Shipment triggers
-- ===========================================================================

-- Allowed operational status changes.
create function app.shipment_status_change_allowed(p_from text, p_to text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_from, p_to) in (
    ('booked', 'in_progress'), ('booked', 'on_hold'), ('booked', 'cancelled'),
    ('in_progress', 'on_hold'), ('in_progress', 'completed'), ('in_progress', 'cancelled'),
    ('on_hold', 'in_progress'), ('on_hold', 'cancelled')
  );
$$;

-- Gap-free reference + initial state. The counter row stays locked until
-- the inserting transaction ends; a rolled-back insert rolls back its number.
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

  new.reference := 'CFG-' || case new.direction when 'import' then 'IMP' else 'EXP' end
    || '-' || v_year || '-' || lpad(v_next::text, 5, '0');
  new.status := 'booked';
  new.completed_at := null;
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger shipments_assign_reference
  before insert on public.shipments
  for each row execute function app.shipments_before_insert();

-- Integrity rules (SECURITY DEFINER so lookups are not hidden by the caller's RLS).
create function app.shipments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.reference is distinct from old.reference
       or new.direction is distinct from old.direction
       or new.mode is distinct from old.mode
       or new.created_by is distinct from old.created_by then
      raise exception 'reference, direction, mode and created_by cannot be changed'
        using errcode = 'integrity_constraint_violation';
    end if;

    if new.status is distinct from old.status then
      if not app.shipment_status_change_allowed(old.status, new.status) then
        raise exception 'Status cannot change from % to %', old.status, new.status using errcode = 'check_violation';
      end if;
      if new.status in ('on_hold', 'cancelled')
         and coalesce(btrim(current_setting('app.status_note', true)), '') = '' then
        raise exception 'A note is required to put a shipment on hold or cancel it' using errcode = 'check_violation';
      end if;
      if new.status = 'completed' and exists (
           select 1 from public.shipment_milestones m
           where m.shipment_id = new.id and m.is_required and m.status <> 'completed') then
        raise exception 'All required milestones must be completed first' using errcode = 'check_violation';
      end if;
      new.completed_at := case when new.status = 'completed' then now() end;
    elsif old.status in ('completed', 'cancelled') and (select auth.uid()) is not null then
      raise exception 'Completed or cancelled shipments cannot be edited' using errcode = 'check_violation';
    else
      new.completed_at := old.completed_at;
    end if;

    if new.client_id is distinct from old.client_id and old.status <> 'booked' then
      raise exception 'The client can only be changed while the shipment is booked' using errcode = 'check_violation';
    end if;
  end if;

  if (tg_op = 'INSERT' or new.client_id is distinct from old.client_id)
     and not exists (
       select 1 from public.clients c
       where c.id = new.client_id and c.company_id = new.company_id and c.status = 'active') then
    raise exception 'Shipments can only be booked for an active client of this company' using errcode = 'check_violation';
  end if;

  if new.assigned_to is not null
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and not app.is_active_member(new.company_id, new.assigned_to) then
    raise exception 'The assignee must be an active member of this company' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger shipments_guard
  before insert or update on public.shipments
  for each row execute function app.shipments_guard();

-- Status history (initial 'booked' and every change).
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
      new.company_id, new.id,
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

-- New shipments copy the company's active milestone templates for their direction.
create function app.shipments_create_milestones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.shipment_milestones (company_id, shipment_id, template_id, name, description, sort_order, is_required)
  select new.company_id, new.id, t.id, t.name, t.description, t.sort_order, t.is_required
  from public.milestone_templates t
  where t.company_id = new.company_id and t.direction = new.direction and t.is_active;
  return null;
end;
$$;

create trigger shipments_create_milestones
  after insert on public.shipments
  for each row execute function app.shipments_create_milestones();

-- Append-only histories: deletion only as part of a cascade (parent gone).
create function app.block_history_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.shipments where id = old.shipment_id) then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end;
$$;

create trigger shipment_status_events_append_only
  before update or delete on public.shipment_status_events
  for each row execute function app.block_history_mutation();
create trigger shipment_milestone_events_append_only
  before update or delete on public.shipment_milestone_events
  for each row execute function app.block_history_mutation();

-- ===========================================================================
-- 4. Milestone triggers
-- ===========================================================================
create function app.shipment_milestones_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ship_status text;
  v_uid uuid := (select auth.uid());
begin
  select status into v_ship_status from public.shipments where id = coalesce(new.shipment_id, old.shipment_id);
  if tg_op = 'DELETE' then
    if v_ship_status is null then return old; end if;  -- cascade
    if v_ship_status in ('completed', 'cancelled') then
      raise exception 'Milestones of a completed or cancelled shipment cannot be changed' using errcode = 'check_violation';
    end if;
    return old;
  end if;

  -- (API users only: system maintenance such as a deleted user's references
  -- being cleared runs without auth.uid().)
  if v_ship_status in ('completed', 'cancelled') and v_uid is not null then
    raise exception 'Milestones of a completed or cancelled shipment cannot be changed' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' then
    if new.template_id is not null and not exists (
         select 1 from public.milestone_templates t where t.id = new.template_id and t.company_id = new.company_id) then
      raise exception 'Template belongs to another company' using errcode = 'check_violation';
    end if;
  else
    if new.shipment_id is distinct from old.shipment_id or new.template_id is distinct from old.template_id
       or new.is_required is distinct from old.is_required then
      raise exception 'shipment, template and required flag cannot be changed' using errcode = 'integrity_constraint_violation';
    end if;
    -- The responsible staff member (without management rights) may only
    -- progress the milestone and write notes.
    if v_uid is not null and not app.can_manage_shipment(new.shipment_id)
       and (new.name is distinct from old.name or new.description is distinct from old.description
            or new.sort_order is distinct from old.sort_order or new.responsible_id is distinct from old.responsible_id
            or new.due_on is distinct from old.due_on) then
      raise exception 'Only shipment managers can change milestone details' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if new.status = 'not_applicable' and new.is_required then
    raise exception 'A required milestone cannot be marked not applicable' using errcode = 'check_violation';
  end if;

  if new.responsible_id is not null
     and (tg_op = 'INSERT' or new.responsible_id is distinct from old.responsible_id)
     and not app.is_active_member(new.company_id, new.responsible_id) then
    raise exception 'The responsible person must be an active member of this company' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'in_progress' then
      new.started_at := coalesce(new.started_at, now());
    end if;
    if new.status = 'completed' then
      new.completed_at := now();
      new.completed_by := v_uid;
    else
      new.completed_at := null;
      new.completed_by := null;
    end if;
    if new.status = 'pending' then
      new.started_at := null;
    end if;
  else
    new.started_at := old.started_at;
    new.completed_at := old.completed_at;
    new.completed_by := old.completed_by;
  end if;
  return new;
end;
$$;

create trigger shipment_milestones_guard
  before insert or update or delete on public.shipment_milestones
  for each row execute function app.shipment_milestones_guard();

-- Completion history: every status, responsible or note change.
create function app.shipment_milestones_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and (new.status <> 'pending' or new.responsible_id is not null or new.notes is not null)
     or tg_op = 'UPDATE' and (new.status is distinct from old.status
                              or new.responsible_id is distinct from old.responsible_id
                              or new.notes is distinct from old.notes) then
    insert into public.shipment_milestone_events
      (company_id, shipment_id, milestone_id, from_status, to_status, responsible_id, note, created_by)
    values (
      new.company_id, new.shipment_id, new.id,
      case when tg_op = 'UPDATE' then old.status end,
      new.status, new.responsible_id,
      case when tg_op = 'INSERT' or new.notes is distinct from old.notes then new.notes end,
      (select auth.uid())
    );
  end if;
  return null;
end;
$$;

create trigger shipment_milestones_record
  after insert or update on public.shipment_milestones
  for each row execute function app.shipment_milestones_record();

-- Generic triggers.
create trigger shipments_set_updated_at before update on public.shipments
  for each row execute function app.set_updated_at();
create trigger milestone_templates_set_updated_at before update on public.milestone_templates
  for each row execute function app.set_updated_at();
create trigger shipment_milestones_set_updated_at before update on public.shipment_milestones
  for each row execute function app.set_updated_at();
create trigger shipments_lock_company before update on public.shipments
  for each row execute function app.prevent_company_change();
create trigger milestone_templates_lock_company before update on public.milestone_templates
  for each row execute function app.prevent_company_change();
create trigger shipment_milestones_lock_company before update on public.shipment_milestones
  for each row execute function app.prevent_company_change();
create trigger shipments_audit after insert or update or delete on public.shipments
  for each row execute function app.audit_row_change();
create trigger milestone_templates_audit after insert or update or delete on public.milestone_templates
  for each row execute function app.audit_row_change();
create trigger shipment_milestones_audit after insert or update or delete on public.shipment_milestones
  for each row execute function app.audit_row_change();

-- ===========================================================================
-- 5. RPCs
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

-- Client portal list: created in the containers migration (it counts containers).

-- ===========================================================================
-- 6. Privileges and RLS
-- ===========================================================================
create function app.can_manage_shipment(p_shipment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shipments s
    where s.id = p_shipment_id and app.can_manage_shipments(s.company_id, s.direction)
  );
$$;

revoke all on function
  app.shipment_status_change_allowed(text, text), app.can_manage_shipment(uuid),
  app.shipments_before_insert(), app.shipments_guard(), app.shipments_record_status(),
  app.shipments_create_milestones(), app.block_history_mutation(),
  app.shipment_milestones_guard(), app.shipment_milestones_record()
from public, anon;
grant execute on function app.shipment_status_change_allowed(text, text), app.can_manage_shipment(uuid)
  to authenticated, service_role;
revoke all on function public.change_shipment_status(uuid, text, text) from public, anon;
grant execute on function public.change_shipment_status(uuid, text, text) to authenticated;

alter table public.shipments                   enable row level security;
alter table public.shipment_reference_counters enable row level security;
alter table public.shipment_status_events      enable row level security;
alter table public.milestone_templates         enable row level security;
alter table public.shipment_milestones         enable row level security;
alter table public.shipment_milestone_events   enable row level security;

revoke all on public.shipments, public.shipment_reference_counters, public.shipment_status_events,
  public.milestone_templates, public.shipment_milestones, public.shipment_milestone_events
from anon, authenticated;

-- shipments: reference/status/created_by/completed_at never client-writable.
grant select on public.shipments to authenticated;
grant insert (company_id, client_id, direction, load_type, priority, booking_reference, commodity, quantity,
  quantity_unit, gross_weight_kg, volume_cbm, shipping_line_id, vessel_name, voyage_number, port_of_loading,
  port_of_discharge, final_destination, shipment_date, etd, eta, ata, incoterm, bill_of_lading_no,
  assigned_to, internal_notes) on public.shipments to authenticated;
grant update (client_id, load_type, priority, booking_reference, commodity, quantity, quantity_unit,
  gross_weight_kg, volume_cbm, shipping_line_id, vessel_name, voyage_number, port_of_loading,
  port_of_discharge, final_destination, shipment_date, etd, eta, ata, incoterm, bill_of_lading_no,
  assigned_to, internal_notes) on public.shipments to authenticated;

create policy shipments_select on public.shipments
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy shipments_insert on public.shipments
  for insert to authenticated with check (app.can_manage_shipments(company_id, direction));
create policy shipments_update on public.shipments
  for update to authenticated
  using (app.can_manage_shipments(company_id, direction))
  with check (app.can_manage_shipments(company_id, direction));
-- No delete: shipments are cancelled, never deleted.

grant select on public.shipment_status_events to authenticated;
create policy shipment_status_events_select on public.shipment_status_events
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));

-- milestone templates: readable by shipment viewers, managed with workflows.manage.
-- No delete: deactivate a template instead, so shipments keep their milestones.
grant select on public.milestone_templates to authenticated;
grant insert (company_id, direction, name, description, sort_order, is_required, is_active)
  on public.milestone_templates to authenticated;
grant update (name, description, sort_order, is_required, is_active) on public.milestone_templates to authenticated;
create policy milestone_templates_select on public.milestone_templates
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy milestone_templates_insert on public.milestone_templates
  for insert to authenticated with check (app.has_permission(company_id, 'workflows.manage'));
create policy milestone_templates_update on public.milestone_templates
  for update to authenticated
  using (app.has_permission(company_id, 'workflows.manage'))
  with check (app.has_permission(company_id, 'workflows.manage'));

-- shipment milestones: managers of the shipment's direction, or the responsible person.
grant select, delete on public.shipment_milestones to authenticated;
grant insert (company_id, shipment_id, name, description, sort_order, is_required, status, responsible_id, due_on, notes)
  on public.shipment_milestones to authenticated;
grant update (name, description, sort_order, status, responsible_id, due_on, notes)
  on public.shipment_milestones to authenticated;
create policy shipment_milestones_select on public.shipment_milestones
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy shipment_milestones_insert on public.shipment_milestones
  for insert to authenticated with check (app.can_manage_shipment(shipment_id));
create policy shipment_milestones_update on public.shipment_milestones
  for update to authenticated
  using (app.can_manage_shipment(shipment_id)
         or (responsible_id = (select auth.uid()) and app.has_permission(company_id, 'shipments.view')))
  with check (app.can_manage_shipment(shipment_id)
         or (responsible_id = (select auth.uid()) and app.has_permission(company_id, 'shipments.view')));
-- Only ad-hoc milestones (not from a template) can be removed.
create policy shipment_milestones_delete on public.shipment_milestones
  for delete to authenticated using (template_id is null and app.can_manage_shipment(shipment_id));

grant select on public.shipment_milestone_events to authenticated;
create policy shipment_milestone_events_select on public.shipment_milestone_events
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
