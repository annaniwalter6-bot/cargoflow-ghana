-- CargoFlow Ghana — Phase 2, migration E: vessel schedules, change history,
-- shipment linking and CSV import.
--
-- Sources: 'manual' and 'csv_import' work today. 'mps_ghana' and 'icums' are
-- reserved for future AUTHORISED integrations (see src/features/vessels/providers);
-- nothing here scrapes portals or calls external endpoints.

create table public.vessel_schedules (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id) on delete cascade,
  vessel_name        text not null check (char_length(btrim(vessel_name)) between 2 and 100),
  imo_number         text check (imo_number is null or app.is_valid_imo_number(imo_number)),
  shipping_line_id   uuid,
  voyage_number      text not null check (char_length(btrim(voyage_number)) between 1 and 40),
  port               text not null check (char_length(btrim(port)) between 2 and 100),
  terminal           text check (terminal is null or char_length(terminal) <= 100),
  eta                timestamptz,
  etd                timestamptz,
  ata                timestamptz,
  atd                timestamptz,
  manifest_reference text check (manifest_reference is null or char_length(manifest_reference) <= 60),
  source             text not null default 'manual' check (source in ('manual', 'csv_import', 'mps_ghana', 'icums')),
  source_reference   text check (source_reference is null or char_length(source_reference) <= 200),
  last_verified_at   timestamptz,
  notes              text check (notes is null or char_length(notes) <= 500),
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (shipping_line_id, company_id) references public.shipping_lines (id, company_id),
  unique (id, company_id),
  check (etd is null or eta is null or etd >= eta),
  check (atd is null or ata is null or atd >= ata)
);
comment on table public.vessel_schedules is 'Port call of a vessel voyage at a port (e.g. Tema, Takoradi).';
-- Natural key used by imports: one row per vessel + voyage + port.
create unique index vessel_schedules_natural_uidx
  on public.vessel_schedules (company_id, lower(vessel_name), lower(voyage_number), lower(port));
create index vessel_schedules_eta_idx on public.vessel_schedules (company_id, eta);

create table public.vessel_schedule_changes (
  id             bigint generated always as identity primary key,
  company_id     uuid not null,
  schedule_id    uuid not null,
  change_type    text not null check (change_type in ('created', 'updated')),
  changed_fields jsonb not null default '{}'::jsonb,
  source         text not null,
  changed_by     uuid references public.profiles (id) on delete set null,
  changed_at     timestamptz not null default now(),
  foreign key (schedule_id, company_id) references public.vessel_schedules (id, company_id) on delete cascade
);
comment on table public.vessel_schedule_changes is 'Append-only change history: {field: {old, new}} per change.';
create index vessel_schedule_changes_schedule_idx on public.vessel_schedule_changes (schedule_id, changed_at);

-- Link shipments to schedules.
alter table public.shipments
  add constraint shipments_vessel_schedule_fk
  foreign key (vessel_schedule_id, company_id) references public.vessel_schedules (id, company_id);
create index shipments_vessel_schedule_idx on public.shipments (vessel_schedule_id);
grant insert (vessel_schedule_id), update (vessel_schedule_id) on public.shipments to authenticated;

-- ===========================================================================
-- Triggers
-- ===========================================================================
create function app.vessel_schedules_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.vessel_name := upper(btrim(new.vessel_name));
  new.voyage_number := upper(btrim(new.voyage_number));
  new.port := btrim(new.port);
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then
      new.created_by := (select auth.uid());
    end if;
  elsif new.created_by is distinct from old.created_by then
    raise exception 'created_by cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end;
$$;

create trigger vessel_schedules_before_write before insert or update on public.vessel_schedules
  for each row execute function app.vessel_schedules_before_write();

create function app.vessel_schedules_record_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := to_jsonb(new);
  v_changes jsonb := '{}'::jsonb;
  v_key text;
begin
  for v_key in
    select unnest(array['vessel_name', 'imo_number', 'shipping_line_id', 'voyage_number', 'port', 'terminal',
                        'eta', 'etd', 'ata', 'atd', 'manifest_reference', 'source', 'source_reference',
                        'last_verified_at', 'notes'])
  loop
    if (v_old -> v_key) is distinct from (v_new -> v_key) and not (tg_op = 'INSERT' and v_new -> v_key = 'null'::jsonb) then
      v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('old', v_old -> v_key, 'new', v_new -> v_key));
    end if;
  end loop;
  if tg_op = 'INSERT' or v_changes <> '{}'::jsonb then
    insert into public.vessel_schedule_changes (company_id, schedule_id, change_type, changed_fields, source, changed_by)
    values (new.company_id, new.id, case when tg_op = 'INSERT' then 'created' else 'updated' end,
            v_changes, new.source, (select auth.uid()));
  end if;
  return null;
end;
$$;

create trigger vessel_schedules_record_change after insert or update on public.vessel_schedules
  for each row execute function app.vessel_schedules_record_change();

create function app.block_schedule_change_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.vessel_schedules where id = old.schedule_id) then
    return old;
  end if;
  raise exception 'Vessel schedule history is append-only' using errcode = 'insufficient_privilege';
end;
$$;

create trigger vessel_schedule_changes_append_only before update or delete on public.vessel_schedule_changes
  for each row execute function app.block_schedule_change_mutation();

-- Linking a shipment to a schedule copies the vessel and voyage onto the shipment.
create function app.shipments_sync_vessel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sched public.vessel_schedules;
begin
  if new.vessel_schedule_id is not null
     and (tg_op = 'INSERT' or new.vessel_schedule_id is distinct from old.vessel_schedule_id) then
    select * into v_sched from public.vessel_schedules where id = new.vessel_schedule_id and company_id = new.company_id;
    if found then
      new.vessel_name := v_sched.vessel_name;
      new.voyage_number := v_sched.voyage_number;
      new.shipping_line_id := coalesce(new.shipping_line_id, v_sched.shipping_line_id);
    end if;
  end if;
  return new;
end;
$$;

create trigger shipments_sync_vessel before insert or update of vessel_schedule_id on public.shipments
  for each row execute function app.shipments_sync_vessel();

create trigger vessel_schedules_set_updated_at before update on public.vessel_schedules
  for each row execute function app.set_updated_at();
create trigger vessel_schedules_lock_company before update on public.vessel_schedules
  for each row execute function app.prevent_company_change();
create trigger vessel_schedules_audit after insert or update or delete on public.vessel_schedules
  for each row execute function app.audit_row_change();

-- ===========================================================================
-- CSV import (rows validated in the app first; constraints are the backstop).
-- SECURITY INVOKER: RLS and grants of the caller apply; all-or-nothing.
-- ===========================================================================
create function public.import_vessel_schedules(p_company_id uuid, p_rows jsonb)
returns table (inserted integer, updated integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
  v_line_id uuid;
  v_line_name text;
  v_was_insert boolean;
  v_ins int := 0;
  v_upd int := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Expected an array of at most 2000 rows' using errcode = 'invalid_parameter_value';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_line_id := null;
    v_line_name := nullif(btrim(v_row ->> 'shipping_line'), '');
    if v_line_name is not null then
      select id into v_line_id from public.shipping_lines
       where company_id = p_company_id and lower(name) = lower(v_line_name);
      if v_line_id is null then
        insert into public.shipping_lines (company_id, name) values (p_company_id, v_line_name) returning id into v_line_id;
      end if;
    end if;

    insert into public.vessel_schedules as vs (company_id, vessel_name, imo_number, shipping_line_id, voyage_number, port,
      terminal, eta, etd, ata, atd, manifest_reference, source, source_reference, last_verified_at)
    values (p_company_id, v_row ->> 'vessel_name', nullif(v_row ->> 'imo_number', ''), v_line_id,
      v_row ->> 'voyage_number', v_row ->> 'port', nullif(v_row ->> 'terminal', ''),
      nullif(v_row ->> 'eta', '')::timestamptz, nullif(v_row ->> 'etd', '')::timestamptz,
      nullif(v_row ->> 'ata', '')::timestamptz, nullif(v_row ->> 'atd', '')::timestamptz,
      nullif(v_row ->> 'manifest_reference', ''), 'csv_import', nullif(v_row ->> 'source_reference', ''), now())
    on conflict (company_id, lower(vessel_name), lower(voyage_number), lower(port)) do update set
      imo_number = coalesce(excluded.imo_number, vs.imo_number),
      shipping_line_id = coalesce(excluded.shipping_line_id, vs.shipping_line_id),
      terminal = coalesce(excluded.terminal, vs.terminal),
      eta = coalesce(excluded.eta, vs.eta),
      etd = coalesce(excluded.etd, vs.etd),
      ata = coalesce(excluded.ata, vs.ata),
      atd = coalesce(excluded.atd, vs.atd),
      manifest_reference = coalesce(excluded.manifest_reference, vs.manifest_reference),
      source = 'csv_import',
      source_reference = coalesce(excluded.source_reference, vs.source_reference),
      last_verified_at = now()
    returning (xmax = 0) into v_was_insert;

    if v_was_insert then v_ins := v_ins + 1; else v_upd := v_upd + 1; end if;
  end loop;
  return query select v_ins, v_upd;
end;
$$;

-- ===========================================================================
-- Privileges and RLS
-- ===========================================================================
revoke all on function app.vessel_schedules_before_write(), app.vessel_schedules_record_change(),
  app.block_schedule_change_mutation(), app.shipments_sync_vessel() from public, anon;
revoke all on function public.import_vessel_schedules(uuid, jsonb) from public, anon;
grant execute on function public.import_vessel_schedules(uuid, jsonb) to authenticated;

alter table public.vessel_schedules        enable row level security;
alter table public.vessel_schedule_changes enable row level security;
revoke all on public.vessel_schedules, public.vessel_schedule_changes from anon, authenticated;

grant select on public.vessel_schedules to authenticated;
grant insert (company_id, vessel_name, imo_number, shipping_line_id, voyage_number, port, terminal, eta, etd, ata, atd,
  manifest_reference, source, source_reference, last_verified_at, notes) on public.vessel_schedules to authenticated;
grant update (vessel_name, imo_number, shipping_line_id, voyage_number, port, terminal, eta, etd, ata, atd,
  manifest_reference, source, source_reference, last_verified_at, notes) on public.vessel_schedules to authenticated;
create policy vessel_schedules_select on public.vessel_schedules
  for select to authenticated using (app.has_permission(company_id, 'vessels.view'));
create policy vessel_schedules_insert on public.vessel_schedules
  for insert to authenticated with check (app.has_permission(company_id, 'vessels.manage'));
create policy vessel_schedules_update on public.vessel_schedules
  for update to authenticated
  using (app.has_permission(company_id, 'vessels.manage'))
  with check (app.has_permission(company_id, 'vessels.manage'));
-- No delete: schedules linked to shipments keep their history.

grant select on public.vessel_schedule_changes to authenticated;
create policy vessel_schedule_changes_select on public.vessel_schedule_changes
  for select to authenticated using (app.has_permission(company_id, 'vessels.view'));
