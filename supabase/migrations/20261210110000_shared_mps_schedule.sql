-- The MPS Tema berthing schedule is public port information, the same for every
-- forwarder (owner decision 2026-12-09: share it across all companies).
--
-- Each report is stored once at platform level and applied to EVERY active
-- company through the existing app.import_mps_berthing_schedule(). Every
-- company therefore keeps its own copy of the port calls, so shipments still
-- link to a schedule inside their own company, per-company RLS is unchanged,
-- and linked open shipments in every company follow the vessel.
-- A company that is approved (or reactivated) later receives the latest report
-- straight away.

-- ===========================================================================
-- 1. Reports received (platform level; not visible to app users)
-- ===========================================================================
create table public.mps_berthing_reports (
  id                bigint generated always as identity primary key,
  source_reference  text not null unique check (char_length(source_reference) between 1 and 200),
  generated_at      timestamptz not null,
  file_name         text check (file_name is null or char_length(file_name) <= 200),
  email_received_at timestamptz,
  rows              jsonb not null check (jsonb_typeof(rows) = 'array'),
  issues            jsonb not null default '[]'::jsonb,
  created_at        timestamptz not null default now()
);
comment on table public.mps_berthing_reports is 'Each MPS Tema berthing schedule received (shared port data). Applied to every active company.';
create index mps_berthing_reports_generated_idx on public.mps_berthing_reports (generated_at desc);

alter table public.mps_berthing_reports enable row level security;
revoke all on public.mps_berthing_reports from anon, authenticated;

create function app.mps_berthing_reports_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'mps_berthing_reports is append-only' using errcode = 'insufficient_privilege';
end;
$$;
create trigger mps_berthing_reports_append_only before update or delete on public.mps_berthing_reports
  for each row execute function app.mps_berthing_reports_guard();

-- ===========================================================================
-- 2. Import for all active companies (scheduled job / service role)
-- ===========================================================================
create function app.import_mps_berthing_schedule_all(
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
  v_company record;
  v_result jsonb;
  v_results jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Expected an array of at most 500 rows' using errcode = 'invalid_parameter_value';
  end if;

  -- Keep the report so companies approved later can receive it.
  if p_generated_at is not null then
    insert into public.mps_berthing_reports (source_reference, generated_at, file_name, email_received_at, rows, issues)
    values (p_source_reference, p_generated_at, p_file_name, p_email_received_at, p_rows, coalesce(p_issues, '[]'::jsonb))
    on conflict (source_reference) do nothing;
  end if;

  for v_company in select id, name from public.companies where status = 'active' order by created_at loop
    begin
      v_result := app.import_mps_berthing_schedule(v_company.id, p_source_reference, p_generated_at, p_rows,
        p_issues, p_file_name, p_email_received_at);
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'company', v_company.name, 'status', v_result ->> 'status', 'message', v_result ->> 'message',
        'duplicate', coalesce((v_result ->> 'duplicate')::boolean, false)));
    exception when others then
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'company', v_company.name, 'status', 'error', 'message', sqlerrm));
    end;
  end loop;

  return jsonb_build_object('companies', jsonb_array_length(v_results), 'results', v_results);
end;
$$;

-- Gives one company the most recent report, if it does not have it yet.
create function app.apply_latest_mps_schedule(p_company_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.mps_berthing_reports;
begin
  select * into v_report from public.mps_berthing_reports order by generated_at desc, id desc limit 1;
  if not found then
    return null;
  end if;
  if exists (select 1 from public.schedule_import_runs
             where company_id = p_company_id and source = 'mps_email' and status = 'imported'
               and generated_at >= v_report.generated_at) then
    return null;
  end if;
  return app.import_mps_berthing_schedule(p_company_id, v_report.source_reference, v_report.generated_at,
    v_report.rows, v_report.issues, v_report.file_name, v_report.email_received_at);
end;
$$;

-- ===========================================================================
-- 3. Approving / reactivating a company brings in the current schedule
-- ===========================================================================
create or replace function public.platform_set_company_status(p_company_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  if not app.is_platform_admin() then
    raise exception 'Platform administrators only' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Status must be active or suspended' using errcode = 'invalid_parameter_value';
  end if;
  if p_status = 'suspended' and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason for suspending the company' using errcode = 'check_violation';
  end if;
  select status into v_old from public.companies where id = p_company_id for update;
  if not found then
    raise exception 'Company not found' using errcode = 'no_data_found';
  end if;
  perform set_config('app.platform_rpc', 'on', true);
  update public.companies
     set status = p_status, status_reason = nullif(btrim(p_reason), ''), status_changed_at = now()
   where id = p_company_id;
  perform set_config('app.platform_rpc', 'off', true);
  insert into public.audit_logs (company_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_company_id, (select auth.uid()), 'app.company.status_changed', 'companies', p_company_id::text,
          jsonb_build_object('from', v_old, 'to', p_status, 'reason', nullif(btrim(p_reason), '')));

  -- Shared port data: a newly active company sees the current Tema schedule at once.
  -- Never block the approval on it; the next scheduled import catches up anyway.
  if p_status = 'active' and v_old is distinct from 'active' then
    begin
      perform app.apply_latest_mps_schedule(p_company_id);
    exception when others then
      null;
    end;
  end if;
end;
$$;

-- ===========================================================================
-- 4. Privileges
-- ===========================================================================
revoke all on function app.mps_berthing_reports_guard() from public, anon, authenticated;
revoke all on function app.import_mps_berthing_schedule_all(text, timestamptz, jsonb, jsonb, text, timestamptz),
  app.apply_latest_mps_schedule(uuid) from public, anon, authenticated;
grant execute on function app.import_mps_berthing_schedule_all(text, timestamptz, jsonb, jsonb, text, timestamptz),
  app.apply_latest_mps_schedule(uuid) to service_role;
