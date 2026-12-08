-- CargoFlow Ghana — Phase 2, migration D: container master, shipment links,
-- movement history, free time / demurrage / detention deadlines, portal list.
--
-- Demurrage and detention are tracked as DAYS and DEADLINES only (no money:
-- finance is out of scope for Phase 2).
--   Import: demurrage = discharged → gate-out; detention = gate-out → empty returned.
--   Export: detention = empty collected → gate-in; demurrage = gate-in → loaded.
-- Free time counts the start day as day 1: it expires at the end of
-- (start date + free days − 1), in Africa/Accra.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.containers (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  container_number text not null check (app.is_valid_container_number(container_number)),
  size_type        text not null check (size_type in (
                     '20GP', '40GP', '40HC', '45HC', '20RF', '40RF', '20OT', '40OT', '20FR', '40FR', '20TK')),
  shipping_line_id uuid,
  ownership        text not null default 'coc' check (ownership in ('coc', 'soc')),
  notes            text check (notes is null or char_length(notes) <= 500),
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (shipping_line_id, company_id) references public.shipping_lines (id, company_id),
  unique (company_id, container_number),
  unique (id, company_id)
);
comment on table public.containers is 'Container master record (one per physical container per company). ISO 6346 validated.';
comment on column public.containers.ownership is 'coc = carrier-owned, soc = shipper-owned.';

create table public.shipment_containers (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null,
  shipment_id         uuid not null,
  container_id        uuid not null,
  seal_number         text check (seal_number is null or char_length(seal_number) <= 40),
  demurrage_free_days smallint check (demurrage_free_days is null or demurrage_free_days between 0 and 120),
  detention_free_days smallint check (detention_free_days is null or detention_free_days between 0 and 120),
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  foreign key (container_id, company_id) references public.containers (id, company_id),
  unique (shipment_id, container_id),
  unique (id, company_id)
);
create index shipment_containers_container_idx on public.shipment_containers (container_id);

create table public.container_events (
  id           bigint generated always as identity primary key,
  company_id   uuid not null,
  container_id uuid not null,
  shipment_id  uuid,
  event_type   text not null check (event_type in (
                 'empty_collected', 'stuffed', 'gate_in', 'loaded', 'discharged', 'gate_out', 'empty_returned')),
  occurred_at  timestamptz not null,
  location     text check (location is null or char_length(location) <= 150),
  notes        text check (notes is null or char_length(notes) <= 500),
  recorded_by  uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  voided_at    timestamptz,
  voided_by    uuid references public.profiles (id) on delete set null,
  void_reason  text check (void_reason is null or char_length(btrim(void_reason)) between 3 and 300),
  foreign key (container_id, company_id) references public.containers (id, company_id) on delete cascade,
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  check (occurred_at <= created_at + interval '1 day')
);
comment on table public.container_events is
  'Append-only movement history. Wrong entries are voided with a reason, never edited or deleted.';
create index container_events_container_idx on public.container_events (container_id, occurred_at);
create index container_events_shipment_idx on public.container_events (shipment_id, occurred_at);

-- ===========================================================================
-- 2. Triggers
-- ===========================================================================
create function app.containers_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  elsif tg_op = 'UPDATE' then
    if new.created_by is distinct from old.created_by then
      raise exception 'created_by cannot be changed' using errcode = 'integrity_constraint_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger containers_before_write before insert or update on public.containers
  for each row execute function app.containers_before_write();
create trigger shipment_containers_stamp before insert or update on public.shipment_containers
  for each row execute function app.containers_before_write();

-- Shipment links: shipment must be open; container cannot be unlinked once it has movements.
create function app.shipment_containers_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select status into v_status from public.shipments where id = coalesce(new.shipment_id, old.shipment_id);
  if v_status is null then
    return coalesce(new, old);  -- cascade
  end if;
  if v_status in ('completed', 'cancelled') and (select auth.uid()) is not null then
    raise exception 'Containers of a completed or cancelled shipment cannot be changed' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and (new.shipment_id is distinct from old.shipment_id or new.container_id is distinct from old.container_id) then
    raise exception 'shipment and container cannot be changed; remove and add instead'
      using errcode = 'integrity_constraint_violation';
  end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.container_events e
               where e.shipment_id = old.shipment_id and e.container_id = old.container_id and e.voided_at is null) then
      raise exception 'A container with recorded movements cannot be removed from the shipment' using errcode = 'check_violation';
    end if;
    return old;
  end if;
  return new;
end;
$$;

create trigger shipment_containers_guard before insert or update or delete on public.shipment_containers
  for each row execute function app.shipment_containers_guard();

-- Movement events: linked container, stamped actor, append-only (void only).
create function app.container_events_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.shipment_id is not null and not exists (
         select 1 from public.shipment_containers sc
         where sc.shipment_id = new.shipment_id and sc.container_id = new.container_id) then
      raise exception 'The container is not linked to this shipment' using errcode = 'check_violation';
    end if;
    new.recorded_by := (select auth.uid());
    new.created_at := now();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not exists (select 1 from public.containers where id = old.container_id)
       or (old.shipment_id is not null and not exists (select 1 from public.shipments where id = old.shipment_id)) then
      return old;  -- cascade
    end if;
    raise exception 'Container movements cannot be deleted; void them instead' using errcode = 'insufficient_privilege';
  end if;

  -- UPDATE: only voiding (once) is allowed.
  if old.voided_at is not null then
    raise exception 'This movement is already voided' using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - 'void_reason' - 'voided_at' - 'voided_by') <> (to_jsonb(old) - 'void_reason' - 'voided_at' - 'voided_by')
     or new.void_reason is null then
    raise exception 'Container movements are append-only; only voiding with a reason is allowed'
      using errcode = 'insufficient_privilege';
  end if;
  new.voided_at := now();
  new.voided_by := (select auth.uid());
  return new;
end;
$$;

create trigger container_events_guard before insert or update or delete on public.container_events
  for each row execute function app.container_events_guard();

create trigger containers_set_updated_at before update on public.containers
  for each row execute function app.set_updated_at();
create trigger shipment_containers_set_updated_at before update on public.shipment_containers
  for each row execute function app.set_updated_at();
create trigger containers_lock_company before update on public.containers
  for each row execute function app.prevent_company_change();
create trigger shipment_containers_lock_company before update on public.shipment_containers
  for each row execute function app.prevent_company_change();
create trigger container_events_lock_company before update on public.container_events
  for each row execute function app.prevent_company_change();
create trigger containers_audit after insert or update or delete on public.containers
  for each row execute function app.audit_row_change();
create trigger shipment_containers_audit after insert or update or delete on public.shipment_containers
  for each row execute function app.audit_row_change();
create trigger container_events_audit after insert or update on public.container_events
  for each row execute function app.audit_row_change();

-- Deadline helpers (Africa/Accra calendar days).
--   not_tracked: no start event or no free days recorded
--   running / due_soon (≤ 3 days left) / overdue: period still open
--   closed / closed_late: period ended (on time / after free time)
create function app.deadline_state(p_free_until date, p_ended_at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_free_until is null then 'not_tracked'
    when p_ended_at is not null then
      case when (p_ended_at at time zone 'Africa/Accra')::date > p_free_until then 'closed_late' else 'closed' end
    when app.today_gh() > p_free_until then 'overdue'
    when p_free_until - app.today_gh() <= 3 then 'due_soon'
    else 'running'
  end;
$$;

-- Days beyond free time (0 when within free time, null when not tracked).
create function app.days_over(p_free_until date, p_ended_at timestamptz)
returns integer
language sql
stable
set search_path = ''
as $$
  select case when p_free_until is null then null
    else greatest(0, coalesce((p_ended_at at time zone 'Africa/Accra')::date, app.today_gh()) - p_free_until)
  end;
$$;

-- ===========================================================================
-- 3. Tracking view: latest movement, free time, demurrage and detention
-- ===========================================================================
create view public.shipment_container_tracking
with (security_invoker = true)
as
with ev as (
  select sc.id as shipment_container_id, e.event_type,
         max(e.occurred_at) as occurred_at
  from public.shipment_containers sc
  join public.container_events e
    on e.container_id = sc.container_id and e.shipment_id = sc.shipment_id and e.voided_at is null
  group by sc.id, e.event_type
),
pivot as (
  select sc.id,
    max(ev.occurred_at) filter (where ev.event_type = 'empty_collected') as empty_collected_at,
    max(ev.occurred_at) filter (where ev.event_type = 'stuffed') as stuffed_at,
    max(ev.occurred_at) filter (where ev.event_type = 'gate_in') as gate_in_at,
    max(ev.occurred_at) filter (where ev.event_type = 'loaded') as loaded_at,
    max(ev.occurred_at) filter (where ev.event_type = 'discharged') as discharged_at,
    max(ev.occurred_at) filter (where ev.event_type = 'gate_out') as gate_out_at,
    max(ev.occurred_at) filter (where ev.event_type = 'empty_returned') as empty_returned_at
  from public.shipment_containers sc
  left join ev on ev.shipment_container_id = sc.id
  group by sc.id
),
periods as (
  select sc.id as shipment_container_id, sc.company_id, sc.shipment_id, sc.container_id,
         s.reference, s.direction, s.status as shipment_status, c.container_number, c.size_type,
         sc.seal_number, sc.demurrage_free_days, sc.detention_free_days,
         p.empty_collected_at, p.stuffed_at, p.gate_in_at, p.loaded_at, p.discharged_at, p.gate_out_at, p.empty_returned_at,
         case s.direction when 'import' then p.discharged_at else p.gate_in_at end as dem_start,
         case s.direction when 'import' then p.gate_out_at else p.loaded_at end as dem_end,
         case s.direction when 'import' then p.gate_out_at else p.empty_collected_at end as det_start,
         case s.direction when 'import' then p.empty_returned_at else p.gate_in_at end as det_end,
         (select e.event_type from public.container_events e
           where e.container_id = sc.container_id and e.shipment_id = sc.shipment_id and e.voided_at is null
           order by e.occurred_at desc, e.id desc limit 1) as last_event
  from public.shipment_containers sc
  join public.shipments s on s.id = sc.shipment_id
  join public.containers c on c.id = sc.container_id
  join pivot p on p.id = sc.id
),
deadlines as (
  select p.*,
    case when p.dem_start is not null and p.demurrage_free_days is not null
      then (p.dem_start at time zone 'Africa/Accra')::date + (p.demurrage_free_days - 1) end as demurrage_free_until,
    case when p.det_start is not null and p.detention_free_days is not null
      then (p.det_start at time zone 'Africa/Accra')::date + (p.detention_free_days - 1) end as detention_free_until
  from periods p
)
select d.shipment_container_id, d.company_id, d.shipment_id, d.container_id, d.reference, d.direction,
       d.shipment_status, d.container_number, d.size_type, d.seal_number,
       d.demurrage_free_days, d.detention_free_days,
       d.empty_collected_at, d.stuffed_at, d.gate_in_at, d.loaded_at, d.discharged_at, d.gate_out_at, d.empty_returned_at,
       d.last_event,
       d.demurrage_free_until,
       app.deadline_state(d.demurrage_free_until, d.dem_end) as demurrage_state,
       app.days_over(d.demurrage_free_until, d.dem_end) as demurrage_days,
       d.detention_free_until,
       app.deadline_state(d.detention_free_until, d.det_end) as detention_state,
       app.days_over(d.detention_free_until, d.det_end) as detention_days
from deadlines d;

comment on view public.shipment_container_tracking is
  'Per shipment-container: latest movement, free-time expiry and demurrage/detention state (days only). RLS of the base tables applies (security_invoker).';

-- ===========================================================================
-- 4. Client portal: client-safe, read-only list of the caller's shipments
-- ===========================================================================
create function public.portal_list_shipments()
returns table (
  id uuid, client_id uuid, reference text, direction text, load_type text, status text,
  booking_reference text, commodity text, quantity integer, quantity_unit text,
  vessel_name text, voyage_number text, port_of_loading text, port_of_discharge text,
  final_destination text, shipment_date date, etd date, eta date, ata date,
  container_count bigint, milestones_completed bigint, milestones_total bigint, updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.client_id, s.reference, s.direction, s.load_type, s.status,
         s.booking_reference, s.commodity, s.quantity, s.quantity_unit,
         s.vessel_name, s.voyage_number, s.port_of_loading, s.port_of_discharge,
         s.final_destination, s.shipment_date, s.etd, s.eta, s.ata,
         (select count(*) from public.shipment_containers sc where sc.shipment_id = s.id),
         (select count(*) from public.shipment_milestones m where m.shipment_id = s.id and m.status = 'completed'),
         (select count(*) from public.shipment_milestones m where m.shipment_id = s.id and m.status <> 'not_applicable'),
         s.updated_at
  from public.shipments s
  where s.client_id in (select app.portal_client_ids())
    and s.status <> 'cancelled'
  order by s.created_at desc;
$$;

-- ===========================================================================
-- 5. Privileges and RLS
-- ===========================================================================
revoke all on function app.deadline_state(date, timestamptz), app.days_over(date, timestamptz),
  app.containers_before_write(), app.shipment_containers_guard(), app.container_events_guard()
from public, anon;
grant execute on function app.deadline_state(date, timestamptz), app.days_over(date, timestamptz)
  to authenticated, service_role;
revoke all on function public.portal_list_shipments() from public, anon;
grant execute on function public.portal_list_shipments() to authenticated;

alter table public.containers          enable row level security;
alter table public.shipment_containers enable row level security;
alter table public.container_events    enable row level security;
revoke all on public.containers, public.shipment_containers, public.container_events,
  public.shipment_container_tracking from anon, authenticated;

-- Container master: any shipment manager; no delete (history must survive).
grant select on public.containers to authenticated;
grant insert (company_id, container_number, size_type, shipping_line_id, ownership, notes) on public.containers to authenticated;
grant update (size_type, shipping_line_id, ownership, notes) on public.containers to authenticated;
create policy containers_select on public.containers
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy containers_insert on public.containers
  for insert to authenticated with check (app.can_manage_any_shipments(company_id));
create policy containers_update on public.containers
  for update to authenticated
  using (app.can_manage_any_shipments(company_id)) with check (app.can_manage_any_shipments(company_id));

-- Shipment links: managers of that shipment's direction.
grant select, delete on public.shipment_containers to authenticated;
grant insert (company_id, shipment_id, container_id, seal_number, demurrage_free_days, detention_free_days)
  on public.shipment_containers to authenticated;
grant update (seal_number, demurrage_free_days, detention_free_days) on public.shipment_containers to authenticated;
create policy shipment_containers_select on public.shipment_containers
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy shipment_containers_insert on public.shipment_containers
  for insert to authenticated with check (app.can_manage_shipment(shipment_id));
create policy shipment_containers_update on public.shipment_containers
  for update to authenticated using (app.can_manage_shipment(shipment_id)) with check (app.can_manage_shipment(shipment_id));
create policy shipment_containers_delete on public.shipment_containers
  for delete to authenticated using (app.can_manage_shipment(shipment_id));

-- Movements: insert + void only.
grant select on public.container_events to authenticated;
grant insert (company_id, container_id, shipment_id, event_type, occurred_at, location, notes)
  on public.container_events to authenticated;
grant update (void_reason) on public.container_events to authenticated;
create policy container_events_select on public.container_events
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy container_events_insert on public.container_events
  for insert to authenticated
  with check (case when shipment_id is null then app.can_manage_any_shipments(company_id)
                   else app.can_manage_shipment(shipment_id) end);
create policy container_events_update on public.container_events
  for update to authenticated
  using (case when shipment_id is null then app.can_manage_any_shipments(company_id)
              else app.can_manage_shipment(shipment_id) end)
  with check (case when shipment_id is null then app.can_manage_any_shipments(company_id)
                   else app.can_manage_shipment(shipment_id) end);

grant select on public.shipment_container_tracking to authenticated;
