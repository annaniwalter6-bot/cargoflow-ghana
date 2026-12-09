-- MPS berthing schedule (email) import.
--
-- The company receives MPS Tema Terminal 3's daily "BERTHING SCHEDULE" PDF by
-- email. A scheduled job reads the PDF (src/features/vessels/mps-berthing.ts)
-- and calls app.import_mps_berthing_schedule(), which:
--   * records every email in schedule_import_runs (idempotent per email);
--   * ignores a report that is not newer than the last imported one (senders
--     sometimes re-send or attach an older file — the PDF's own print time
--     decides, not the file name or subject);
--   * upserts each vessel call (vessel + inbound voyage + Tema) with berth,
--     ETB/ATB, booking cut-off, gate closing, ETD and berthing status;
--   * moves linked, still-open shipments' ETA / arrival (imports) and ETD
--     (exports) with the schedule.
-- This is data the company already receives; nothing scrapes MPS systems.
-- The MPS API provider stays "not configured" (see providers/index.ts).

-- ===========================================================================
-- 1. Extra schedule columns (written by the MPS import; read-only in the UI)
-- ===========================================================================
alter table public.vessel_schedules
  add column voyage_out      text check (voyage_out is null or char_length(voyage_out) <= 40),
  add column berth           text check (berth is null or char_length(berth) <= 40),
  add column service         text check (service is null or char_length(service) <= 40),
  add column etb             timestamptz,
  add column atb             timestamptz,
  add column booking_cutoff  timestamptz,
  add column gate_closes     timestamptz,
  add column berthing_status text check (berthing_status is null or berthing_status in ('estimated', 'anchorage', 'alongside', 'other'));
comment on column public.vessel_schedules.berthing_status is 'From the MPS berthing schedule: estimated, anchorage (arrived, waiting), alongside (at berth).';
comment on column public.vessel_schedules.booking_cutoff is 'Export booking cut-off (MPS).';
comment on column public.vessel_schedules.gate_closes is 'Export gate closing / cargo cut-off (MPS).';

alter table public.vessel_schedules drop constraint vessel_schedules_source_check;
alter table public.vessel_schedules add constraint vessel_schedules_source_check
  check (source in ('manual', 'csv_import', 'mps_email', 'mps_ghana', 'icums'));

-- History: track the new fields; a re-verification that changes nothing is
-- not a change (daily imports would otherwise add an entry per vessel per day).
create or replace function app.vessel_schedules_record_change()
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
    select unnest(array['vessel_name', 'imo_number', 'shipping_line_id', 'voyage_number', 'voyage_out', 'port',
                        'terminal', 'berth', 'service', 'eta', 'etb', 'atb', 'etd', 'ata', 'atd',
                        'booking_cutoff', 'gate_closes', 'berthing_status', 'manifest_reference', 'source',
                        'source_reference', 'notes'])
  loop
    if (v_old -> v_key) is distinct from (v_new -> v_key) and not (tg_op = 'INSERT' and v_new -> v_key = 'null'::jsonb) then
      v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('old', v_old -> v_key, 'new', v_new -> v_key));
    end if;
  end loop;
  if tg_op = 'INSERT' or (v_changes - 'source' - 'source_reference') <> '{}'::jsonb then
    insert into public.vessel_schedule_changes (company_id, schedule_id, change_type, changed_fields, source, changed_by)
    values (new.company_id, new.id, case when tg_op = 'INSERT' then 'created' else 'updated' end,
            v_changes, new.source, (select auth.uid()));
  end if;
  return null;
end;
$$;

-- ===========================================================================
-- 2. Import runs (one row per email / file)
-- ===========================================================================
create table public.schedule_import_runs (
  id                bigint generated always as identity primary key,
  company_id        uuid not null references public.companies (id) on delete cascade,
  source            text not null check (source in ('mps_email')),
  source_reference  text not null check (char_length(source_reference) between 1 and 200),
  file_name         text check (file_name is null or char_length(file_name) <= 200),
  email_received_at timestamptz,
  generated_at      timestamptz,
  status            text not null check (status in ('imported', 'stale', 'failed')),
  row_count         integer not null default 0,
  inserted          integer not null default 0,
  updated           integer not null default 0,
  unchanged         integer not null default 0,
  shipments_updated integer not null default 0,
  issues            jsonb not null default '[]'::jsonb,
  message           text check (message is null or char_length(message) <= 500),
  created_at        timestamptz not null default now(),
  unique (company_id, source, source_reference)
);
comment on table public.schedule_import_runs is 'Audit of automatic schedule imports (e.g. each MPS berthing schedule email).';
create index schedule_import_runs_company_idx on public.schedule_import_runs (company_id, source, created_at desc);

-- Append-only (rows go away only with their company).
create function app.schedule_import_runs_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.companies where id = old.company_id) then
    return old;
  end if;
  raise exception 'schedule_import_runs is append-only' using errcode = 'insufficient_privilege';
end;
$$;
create trigger schedule_import_runs_append_only before update or delete on public.schedule_import_runs
  for each row execute function app.schedule_import_runs_guard();

-- ===========================================================================
-- 3. Import function (service role / scheduled job only)
-- ===========================================================================
create function app.import_mps_berthing_schedule(
  p_company_id        uuid,
  p_source_reference  text,
  p_generated_at      timestamptz,
  p_rows              jsonb,
  p_issues            jsonb default '[]'::jsonb,
  p_file_name         text default null,
  p_email_received_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.schedule_import_runs;
  v_latest timestamptz;
  v_row jsonb;
  v_issues jsonb := coalesce(p_issues, '[]'::jsonb);
  v_status text;
  v_line_name text;
  v_line_id uuid;
  v_arrived boolean;
  v_alongside boolean;
  v_eta_ata timestamptz;
  v_etb_atb timestamptz;
  v_sched public.vessel_schedules;
  v_before jsonb;
  v_was_insert boolean;
  v_ins int := 0;
  v_upd int := 0;
  v_same int := 0;
  v_ship int := 0;
  v_s record;
  v_run public.schedule_import_runs;
begin
  if not exists (select 1 from public.companies where id = p_company_id) then
    raise exception 'Unknown company' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Expected an array of at most 500 rows' using errcode = 'invalid_parameter_value';
  end if;

  -- Same email again: return the earlier result.
  select * into v_existing from public.schedule_import_runs
  where company_id = p_company_id and source = 'mps_email' and source_reference = p_source_reference;
  if found then
    return to_jsonb(v_existing) || jsonb_build_object('duplicate', true);
  end if;

  if p_generated_at is null then
    insert into public.schedule_import_runs (company_id, source, source_reference, file_name, email_received_at,
      status, issues, message)
    values (p_company_id, 'mps_email', p_source_reference, p_file_name, p_email_received_at,
      'failed', v_issues, 'The report print date could not be read; nothing was imported.')
    returning * into v_run;
    return to_jsonb(v_run);
  end if;

  select max(generated_at) into v_latest from public.schedule_import_runs
  where company_id = p_company_id and source = 'mps_email' and status = 'imported';
  if v_latest is not null and p_generated_at <= v_latest then
    insert into public.schedule_import_runs (company_id, source, source_reference, file_name, email_received_at,
      generated_at, status, row_count, issues, message)
    values (p_company_id, 'mps_email', p_source_reference, p_file_name, p_email_received_at,
      p_generated_at, 'stale', jsonb_array_length(p_rows), v_issues,
      'Not newer than the schedule already imported (printed ' || to_char(v_latest at time zone 'UTC', 'DD Mon YYYY HH24:MI') || ' GMT); ignored.')
    returning * into v_run;
    return to_jsonb(v_run);
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    begin
      v_status := lower(coalesce(v_row ->> 'status', ''));
      v_status := case when v_status in ('estimated', 'anchorage', 'alongside') then v_status else 'other' end;
      v_arrived := v_status in ('anchorage', 'alongside');
      v_alongside := v_status = 'alongside';
      v_eta_ata := (v_row ->> 'eta_ata')::timestamptz;
      v_etb_atb := (v_row ->> 'etb_atb')::timestamptz;

      v_line_id := null;
      v_line_name := nullif(btrim(v_row ->> 'shipping_line'), '');
      if v_line_name is not null then
        select id into v_line_id from public.shipping_lines
         where company_id = p_company_id and (lower(name) = lower(v_line_name) or lower(scac_code) = lower(v_row ->> 'line_code'))
         order by (lower(name) = lower(v_line_name)) desc limit 1;
        if v_line_id is null then
          insert into public.shipping_lines (company_id, name) values (p_company_id, v_line_name) returning id into v_line_id;
        end if;
      end if;

      select * into v_sched from public.vessel_schedules
       where company_id = p_company_id and lower(vessel_name) = lower(btrim(v_row ->> 'vessel_name'))
         and lower(voyage_number) = lower(btrim(v_row ->> 'voyage_in')) and lower(port) = 'tema';
      v_before := case when found then to_jsonb(v_sched) - 'updated_at' - 'last_verified_at' - 'source_reference' end;

      insert into public.vessel_schedules as vs (company_id, vessel_name, voyage_number, voyage_out, port, terminal,
        shipping_line_id, berth, service, eta, etb, atb, etd, ata, booking_cutoff, gate_closes, berthing_status,
        source, source_reference, last_verified_at)
      values (p_company_id, v_row ->> 'vessel_name', v_row ->> 'voyage_in', nullif(v_row ->> 'voyage_out', ''), 'Tema',
        'MPS Terminal 3', v_line_id, nullif(v_row ->> 'berth', ''), nullif(v_row ->> 'service', ''),
        v_eta_ata,
        case when v_alongside then null else v_etb_atb end,
        case when v_alongside then v_etb_atb end,
        (v_row ->> 'etd')::timestamptz,
        case when v_arrived then v_eta_ata end,
        nullif(v_row ->> 'booking_cutoff', '')::timestamptz, nullif(v_row ->> 'gate_closes', '')::timestamptz,
        v_status, 'mps_email', p_source_reference, now())
      on conflict (company_id, lower(vessel_name), lower(voyage_number), lower(port)) do update set
        voyage_out = coalesce(excluded.voyage_out, vs.voyage_out),
        terminal = coalesce(vs.terminal, excluded.terminal),
        shipping_line_id = coalesce(excluded.shipping_line_id, vs.shipping_line_id),
        berth = coalesce(excluded.berth, vs.berth),
        service = coalesce(excluded.service, vs.service),
        -- Keep the last estimate once the vessel has arrived; record the actual times.
        eta = case when v_arrived then coalesce(vs.eta, excluded.eta) else excluded.eta end,
        etb = case when v_alongside then vs.etb else excluded.etb end,
        atb = coalesce(excluded.atb, vs.atb),
        etd = excluded.etd,
        ata = coalesce(excluded.ata, vs.ata),
        booking_cutoff = coalesce(excluded.booking_cutoff, vs.booking_cutoff),
        gate_closes = coalesce(excluded.gate_closes, vs.gate_closes),
        -- Never move back from alongside / anchorage to an earlier stage.
        berthing_status = case
          when vs.berthing_status = 'alongside' and excluded.berthing_status in ('estimated', 'anchorage') then vs.berthing_status
          when vs.berthing_status = 'anchorage' and excluded.berthing_status = 'estimated' then vs.berthing_status
          else excluded.berthing_status end,
        source = 'mps_email',
        source_reference = excluded.source_reference,
        last_verified_at = now()
      returning * into v_sched;

      v_was_insert := v_before is null;
      if v_was_insert then
        v_ins := v_ins + 1;
      elsif v_before = to_jsonb(v_sched) - 'updated_at' - 'last_verified_at' - 'source_reference' then
        v_same := v_same + 1;
      else
        v_upd := v_upd + 1;
      end if;

      -- Linked, still-open shipments follow the schedule (dates in Ghana = UTC).
      for v_s in
        select s.id, s.direction from public.shipments s
         where s.vessel_schedule_id = v_sched.id and s.company_id = p_company_id
           and s.status in ('booked', 'in_progress', 'on_hold')
      loop
        begin
          if v_s.direction = 'import' then
            update public.shipments
               set eta = coalesce(v_sched.ata, v_sched.eta)::date,
                   ata = coalesce(v_sched.ata::date, ata)
             where id = v_s.id
               and (eta is distinct from coalesce(v_sched.ata, v_sched.eta)::date or ata is distinct from coalesce(v_sched.ata::date, ata));
          else
            update public.shipments set etd = v_sched.etd::date
             where id = v_s.id and etd is distinct from v_sched.etd::date;
          end if;
          if found then v_ship := v_ship + 1; end if;
        exception when others then
          v_issues := v_issues || jsonb_build_array(jsonb_build_object(
            'vessel', v_row ->> 'vessel_name', 'message', 'Linked shipment not updated: ' || sqlerrm));
        end;
      end loop;
    exception when others then
      v_issues := v_issues || jsonb_build_array(jsonb_build_object(
        'vessel', v_row ->> 'vessel_name', 'message', sqlerrm));
    end;
  end loop;

  insert into public.schedule_import_runs (company_id, source, source_reference, file_name, email_received_at,
    generated_at, status, row_count, inserted, updated, unchanged, shipments_updated, issues, message)
  values (p_company_id, 'mps_email', p_source_reference, p_file_name, p_email_received_at,
    p_generated_at, 'imported', jsonb_array_length(p_rows), v_ins, v_upd, v_same, v_ship, v_issues,
    v_ins || ' new, ' || v_upd || ' changed, ' || v_same || ' unchanged'
      || case when v_ship > 0 then ', ' || v_ship || ' shipment(s) updated' else '' end
      || case when jsonb_array_length(v_issues) > 0 then ', ' || jsonb_array_length(v_issues) || ' row(s) need checking' else '' end
      || '.')
  returning * into v_run;
  return to_jsonb(v_run);
end;
$$;

-- ===========================================================================
-- 4. Privileges and RLS
-- ===========================================================================
-- Only the scheduled job (service role / database owner) may run the import.
revoke all on function app.schedule_import_runs_guard() from public, anon, authenticated;
revoke all on function app.import_mps_berthing_schedule(uuid, text, timestamptz, jsonb, jsonb, text, timestamptz)
  from public, anon, authenticated;
grant execute on function app.import_mps_berthing_schedule(uuid, text, timestamptz, jsonb, jsonb, text, timestamptz)
  to service_role;

alter table public.schedule_import_runs enable row level security;
revoke all on public.schedule_import_runs from anon, authenticated;
grant select on public.schedule_import_runs to authenticated;
create policy schedule_import_runs_select on public.schedule_import_runs
  for select to authenticated using (app.has_permission(company_id, 'vessels.view'));
