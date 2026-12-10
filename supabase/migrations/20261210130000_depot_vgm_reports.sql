-- Phase 5, steps 4–8 (owner workflow 2026-12-09, "build what's left" 2026-12-10):
--   4. Depot entry: field officers (role Operations Staff, permission
--      containers.record) record container numbers and seals at the depot.
--   5. VGM per container and the shipping-line paperwork (SI, draft / final
--      bill of lading) per shipment, kept by documentation staff.
--   6. Shipment expenses use the existing Phase 3 expenses table (no change).
--   7. Per-shipment report: shipment_financials() for finance roles.
--   8. Season report: season_report() operational totals for a period.
-- No money is added to operational tables. Every change is audited.

-- ===========================================================================
-- 1. Depot entry
-- ===========================================================================
create function public.record_depot_container(
  p_shipment_id      uuid,
  p_container_number text,
  p_size_type        text,
  p_seal_number      text default null,
  p_event_type       text default null,
  p_location         text default null,
  p_notes            text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ship public.shipments;
  v_number text := upper(regexp_replace(coalesce(p_container_number, ''), '[^A-Za-z0-9]', '', 'g'));
  v_seal text := nullif(upper(btrim(coalesce(p_seal_number, ''))), '');
  v_container uuid;
  v_link uuid;
begin
  select * into v_ship from public.shipments where id = p_shipment_id;
  if not found or not app.has_permission(v_ship.company_id, 'containers.record') then
    raise exception 'Shipment not found or not permitted' using errcode = 'insufficient_privilege';
  end if;
  if v_ship.status in ('completed', 'cancelled') then
    raise exception 'This case is closed; containers can no longer be added' using errcode = 'check_violation';
  end if;
  if not app.is_valid_container_number(v_number) then
    raise exception 'Check the container number: 4 letters and 7 digits, with a valid check digit (e.g. MSCU1234565)'
      using errcode = 'check_violation';
  end if;
  if p_size_type is null or p_size_type not in ('20GP', '40GP', '40HC', '45HC', '20RF', '40RF', '20OT', '40OT', '20FR', '40FR', '20TK') then
    raise exception 'Choose the container size and type' using errcode = 'check_violation';
  end if;
  if v_seal is not null and char_length(v_seal) > 40 then
    raise exception 'The seal number is too long' using errcode = 'check_violation';
  end if;
  if p_event_type is not null and p_event_type not in ('empty_collected', 'stuffed', 'gate_in', 'gate_out', 'empty_returned') then
    raise exception 'Unknown container movement' using errcode = 'check_violation';
  end if;

  select id into v_container from public.containers where company_id = v_ship.company_id and container_number = v_number;
  if v_container is null then
    insert into public.containers (company_id, container_number, size_type, shipping_line_id, notes)
    values (v_ship.company_id, v_number, p_size_type, v_ship.shipping_line_id, nullif(left(btrim(coalesce(p_notes, '')), 500), ''))
    returning id into v_container;
  end if;

  select id into v_link from public.shipment_containers where shipment_id = v_ship.id and container_id = v_container;
  if v_link is null then
    insert into public.shipment_containers (company_id, shipment_id, container_id, seal_number)
    values (v_ship.company_id, v_ship.id, v_container, v_seal)
    returning id into v_link;
  elsif v_seal is not null then
    update public.shipment_containers set seal_number = v_seal where id = v_link and seal_number is distinct from v_seal;
  end if;

  if p_event_type is not null and not exists (
       select 1 from public.container_events e
       where e.shipment_id = v_ship.id and e.container_id = v_container and e.event_type = p_event_type and e.voided_at is null) then
    insert into public.container_events (company_id, container_id, shipment_id, event_type, occurred_at, location, notes, recorded_by)
    values (v_ship.company_id, v_container, v_ship.id, p_event_type, now(),
            nullif(left(btrim(coalesce(p_location, '')), 150), ''), nullif(left(btrim(coalesce(p_notes, '')), 500), ''),
            (select auth.uid()));
  end if;
  return v_link;
end;
$$;
comment on function public.record_depot_container(uuid, text, text, text, text, text, text) is
  'Depot entry (containers.record): links a container (created if new, ISO 6346 checked) to an open case, sets the seal and optionally records a movement. Safe to repeat.';

-- ===========================================================================
-- 2. VGM per container (SOLAS verified gross mass)
-- ===========================================================================
create table public.container_vgm (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references public.companies (id) on delete cascade,
  shipment_container_id uuid not null unique,
  shipment_id           uuid not null,
  gross_mass_kg         numeric(9, 1) check (gross_mass_kg is null or (gross_mass_kg > 0 and gross_mass_kg <= 60000)),
  method                text check (method is null or method in ('method_1', 'method_2')),
  weighbridge_ticket    text check (weighbridge_ticket is null or char_length(weighbridge_ticket) <= 60),
  weighed_on            date,
  signatory_name        text check (signatory_name is null or char_length(btrim(signatory_name)) between 2 and 120),
  status                text not null default 'draft' check (status in ('draft', 'submitted', 'accepted', 'rejected')),
  submitted_on          date,
  accepted_on           date,
  rejection_reason      text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  notes                 text check (notes is null or char_length(notes) <= 500),
  created_by            uuid references public.profiles (id) on delete set null,
  updated_by            uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (shipment_container_id, company_id) references public.shipment_containers (id, company_id) on delete cascade,
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade
);
comment on table public.container_vgm is 'Verified gross mass per container on a shipment: weight, method, signatory and shipping line verification status.';
create index container_vgm_shipment_idx on public.container_vgm (shipment_id);

-- ===========================================================================
-- 3. Shipping-line paperwork per shipment
-- ===========================================================================
create table public.shipment_documentation (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  shipment_id          uuid not null unique,
  si_submitted_on      date,
  si_reference         text check (si_reference is null or char_length(si_reference) <= 60),
  draft_bl_received_on date,
  draft_bl_approved_on date,
  bl_issued_on         date,
  bl_release_type      text check (bl_release_type is null or bl_release_type in ('original', 'telex_release', 'seaway_bill')),
  notes                text check (notes is null or char_length(notes) <= 1000),
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  check (draft_bl_approved_on is null or draft_bl_received_on is null or draft_bl_approved_on >= draft_bl_received_on)
);
comment on table public.shipment_documentation is 'Records sent to the shipping line: shipping instruction, draft bill of lading approval, final bill of lading. Dates only.';

-- ===========================================================================
-- 4. Guards
-- ===========================================================================
create function app.vgm_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_status text;
  v_docs boolean;
begin
  if tg_op = 'INSERT' then
    select sc.shipment_id into new.shipment_id from public.shipment_containers sc
    where sc.id = new.shipment_container_id and sc.company_id = new.company_id;
    if new.shipment_id is null then
      raise exception 'Container not found on this shipment' using errcode = 'check_violation';
    end if;
    new.created_by := v_uid;
    new.created_at := now();
  else
    if new.shipment_container_id is distinct from old.shipment_container_id or new.shipment_id is distinct from old.shipment_id then
      raise exception 'A VGM record cannot move to another container' using errcode = 'integrity_constraint_violation';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := v_uid;

  select status into v_status from public.shipments where id = new.shipment_id;
  if v_status in ('completed', 'cancelled') and v_uid is not null then
    raise exception 'This case is closed; the VGM can no longer change' using errcode = 'check_violation';
  end if;

  -- Field officers (containers.record) may only record the weighing; submitting
  -- to and recording the shipping line's answer is documentation work.
  v_docs := v_uid is null or app.has_permission(new.company_id, 'documents.manage');
  if not v_docs and (new.status <> 'draft' or (tg_op = 'UPDATE' and old.status <> 'draft')) then
    raise exception 'Only documentation staff can submit a VGM or record the shipping line''s answer'
      using errcode = 'insufficient_privilege';
  end if;

  new.weighbridge_ticket := nullif(btrim(new.weighbridge_ticket), '');
  new.signatory_name := nullif(btrim(new.signatory_name), '');

  if tg_op = 'UPDATE' and old.status in ('submitted', 'accepted') and new.status = old.status
     and (new.gross_mass_kg, new.method, new.weighbridge_ticket, new.weighed_on, new.signatory_name)
         is distinct from (old.gross_mass_kg, old.method, old.weighbridge_ticket, old.weighed_on, old.signatory_name) then
    raise exception 'Set the VGM back to draft before changing a submitted weight' using errcode = 'check_violation';
  end if;

  if new.status in ('submitted', 'accepted') then
    if new.gross_mass_kg is null or new.method is null or new.signatory_name is null then
      raise exception 'A VGM needs the weight, the method and the signatory before it is submitted' using errcode = 'check_violation';
    end if;
    if new.submitted_on is null then new.submitted_on := app.today_gh(); end if;
  end if;
  if new.status = 'accepted' and new.accepted_on is null then new.accepted_on := app.today_gh(); end if;
  if new.status <> 'accepted' then new.accepted_on := null; end if;
  if new.status = 'rejected' and char_length(btrim(coalesce(new.rejection_reason, ''))) < 3 then
    raise exception 'Give the shipping line''s reason for rejecting the VGM' using errcode = 'check_violation';
  end if;
  if new.status = 'draft' then new.submitted_on := null; end if;
  return new;
end;
$$;

create function app.shipment_documentation_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_op = 'UPDATE' and new.shipment_id is distinct from old.shipment_id then
    raise exception 'Paperwork cannot move to another shipment' using errcode = 'integrity_constraint_violation';
  end if;
  select status into v_status from public.shipments where id = new.shipment_id and company_id = new.company_id;
  if v_status is null then
    raise exception 'Shipment not found' using errcode = 'check_violation';
  end if;
  if v_status = 'cancelled' and (select auth.uid()) is not null then
    raise exception 'This case is cancelled; its paperwork can no longer change' using errcode = 'check_violation';
  end if;
  new.si_reference := nullif(btrim(new.si_reference), '');
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger container_vgm_guard before insert or update on public.container_vgm
  for each row execute function app.vgm_guard();
create trigger container_vgm_lock_company before update on public.container_vgm
  for each row execute function app.prevent_company_change();
create trigger container_vgm_set_updated_at before update on public.container_vgm
  for each row execute function app.set_updated_at();
create trigger container_vgm_audit after insert or update or delete on public.container_vgm
  for each row execute function app.audit_row_change();

create trigger shipment_documentation_guard before insert or update on public.shipment_documentation
  for each row execute function app.shipment_documentation_guard();
create trigger shipment_documentation_lock_company before update on public.shipment_documentation
  for each row execute function app.prevent_company_change();
create trigger shipment_documentation_set_updated_at before update on public.shipment_documentation
  for each row execute function app.set_updated_at();
create trigger shipment_documentation_audit after insert or update or delete on public.shipment_documentation
  for each row execute function app.audit_row_change();

-- ===========================================================================
-- 5. Per-shipment financials (finance roles only)
-- ===========================================================================
create function public.shipment_financials(p_shipment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ship public.shipments;
  v_result jsonb;
begin
  select * into v_ship from public.shipments where id = p_shipment_id;
  if not found or not app.has_permission(v_ship.company_id, 'finance.view') then
    raise exception 'Not permitted' using errcode = 'insufficient_privilege';
  end if;

  with
  inv as (
    select i.* from public.invoices i
    where i.shipment_id = v_ship.id and i.invoice_number is not null and i.status <> 'voided'
  ),
  exp as (
    select e.*, ec.name as category_name, s.name as supplier_name
    from public.expenses e
    join public.expense_categories ec on ec.id = e.category_id
    left join public.suppliers s on s.id = e.supplier_id
    where e.shipment_id = v_ship.id and e.status = 'recorded'
  ),
  totals as (
    select
      coalesce((select sum(app.to_base(subtotal_services, exchange_rate)) from inv), 0) as revenue_base,
      coalesce((select sum(app.to_base(subtotal_disbursements, exchange_rate)) from inv), 0) as disbursements_invoiced_base,
      coalesce((select sum(app.to_base(tax_total, exchange_rate)) from inv), 0) as tax_base,
      coalesce((select sum(app.to_base(total, exchange_rate)) from inv), 0) as invoiced_base,
      coalesce((select sum(app.to_base(balance_due, exchange_rate)) from inv where status in ('issued', 'partially_paid')), 0) as outstanding_base,
      coalesce((select sum(app.to_base(amount, exchange_rate)) from exp where not is_disbursement), 0) as cost_base,
      coalesce((select sum(app.to_base(amount, exchange_rate)) from exp where is_disbursement), 0) as disbursements_paid_base
  )
  select jsonb_build_object(
    'revenue_base', t.revenue_base,
    'cost_base', t.cost_base,
    'margin_base', t.revenue_base - t.cost_base,
    'margin_pct', case when t.revenue_base > 0 then round((t.revenue_base - t.cost_base) / t.revenue_base * 100, 1) end,
    'tax_base', t.tax_base,
    'invoiced_base', t.invoiced_base,
    'outstanding_base', t.outstanding_base,
    'disbursements_paid_base', t.disbursements_paid_base,
    'disbursements_invoiced_base', t.disbursements_invoiced_base,
    'invoices', (select coalesce(jsonb_agg(x order by x.issue_date, x.invoice_number), '[]'::jsonb) from (
      select id, invoice_number, issue_date, currency::text as currency, subtotal_services, subtotal_disbursements, tax_total,
             total, balance_due, status
      from inv) x),
    'expenses', (select coalesce(jsonb_agg(x order by x.incurred_on, x.expense_number), '[]'::jsonb) from (
      select id, expense_number, incurred_on, category_name, supplier_name, description, currency::text as currency, amount,
             is_disbursement, app.to_base(amount, exchange_rate) as amount_base
      from exp) x)
  ) into v_result
  from totals t;
  return v_result;
end;
$$;
comment on function public.shipment_financials(uuid) is
  'Revenue (issued invoices, services only), costs (non-disbursement expenses), margin and disbursements for one shipment, in GHS at stored rates. finance.view only.';

-- ===========================================================================
-- 6. Season report (operational totals for a period)
-- ===========================================================================
create function public.season_report(p_company_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not app.has_permission(p_company_id, 'reports.operational.view') then
    raise exception 'Not permitted' using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Invalid period' using errcode = 'invalid_parameter_value';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'Period too long (max 10 years)' using errcode = 'invalid_parameter_value';
  end if;

  with
  ships as (
    -- A shipment belongs to the period in which it was booked (Ghana time).
    select s.* from public.shipments s
    where s.company_id = p_company_id
      and (s.created_at at time zone 'Africa/Accra')::date between p_from and p_to
  ),
  boxes as (
    select sc.shipment_id, c.size_type,
           case when left(c.size_type, 2) = '20' then 1 else 2 end as teu
    from public.shipment_containers sc
    join public.containers c on c.id = sc.container_id
    where sc.shipment_id in (select id from ships)
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'shipments', jsonb_build_object(
      'total', (select count(*) from ships where status <> 'cancelled'),
      'import', (select count(*) from ships where direction = 'import' and status <> 'cancelled'),
      'export', (select count(*) from ships where direction = 'export' and status <> 'cancelled'),
      'fcl', (select count(*) from ships where load_type = 'fcl' and status <> 'cancelled'),
      'lcl', (select count(*) from ships where load_type = 'lcl' and status <> 'cancelled'),
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
        select status, count(*) as n from ships group by status) x)
    ),
    'containers', jsonb_build_object(
      'count', (select count(*) from boxes b join ships s on s.id = b.shipment_id where s.status <> 'cancelled'),
      'teu', (select coalesce(sum(teu), 0) from boxes b join ships s on s.id = b.shipment_id where s.status <> 'cancelled'),
      'by_size', (select coalesce(jsonb_agg(x order by x.count desc), '[]'::jsonb) from (
        select b.size_type, count(*) as count from boxes b join ships s on s.id = b.shipment_id
        where s.status <> 'cancelled' group by b.size_type) x)
    ),
    'turnaround_days', (select round(avg(extract(epoch from (completed_at - created_at)) / 86400)::numeric, 1)
                        from ships where status = 'completed' and completed_at is not null),
    'by_month', (select coalesce(jsonb_agg(x order by x.month), '[]'::jsonb) from (
      select m.month,
             count(*) filter (where m.direction = 'import') as import,
             count(*) filter (where m.direction = 'export') as export,
             sum(m.teu) as teu
      from (
        select to_char(s.created_at at time zone 'Africa/Accra', 'YYYY-MM') as month, s.direction,
               coalesce((select sum(b.teu) from boxes b where b.shipment_id = s.id), 0) as teu
        from ships s where s.status <> 'cancelled'
      ) m
      group by m.month) x),
    'top_clients', (select coalesce(jsonb_agg(x order by x.shipments desc, x.name), '[]'::jsonb) from (
      select c.id, c.name, count(*) as shipments,
             coalesce((select sum(b.teu) from boxes b join ships s2 on s2.id = b.shipment_id
                       where s2.client_id = c.id and s2.status <> 'cancelled'), 0) as teu
      from ships s join public.clients c on c.id = s.client_id
      where s.status <> 'cancelled'
      group by c.id, c.name
      order by 3 desc, 2
      limit 10) x),
    'by_shipping_line', (select coalesce(jsonb_agg(x order by x.shipments desc, x.name), '[]'::jsonb) from (
      select m.name, count(*) as shipments, sum(m.teu) as teu
      from (
        select coalesce(l.name, 'Not recorded') as name,
               coalesce((select sum(b.teu) from boxes b where b.shipment_id = s.id), 0) as teu
        from ships s left join public.shipping_lines l on l.id = s.shipping_line_id
        where s.status <> 'cancelled'
      ) m
      group by m.name
      order by 2 desc, 1
      limit 10) x)
  ) into v_result;
  return v_result;
end;
$$;
comment on function public.season_report(uuid, date, date) is
  'Operational totals for shipments booked in a period: counts by direction and status, containers and TEU, months, top clients and shipping lines. reports.operational.view only.';

-- ===========================================================================
-- 7. Privileges and RLS
-- ===========================================================================
revoke all on function app.vgm_guard(), app.shipment_documentation_guard() from public, anon, authenticated;
revoke all on function public.record_depot_container(uuid, text, text, text, text, text, text) from public, anon;
revoke all on function public.shipment_financials(uuid) from public, anon;
revoke all on function public.season_report(uuid, date, date) from public, anon;
grant execute on function public.record_depot_container(uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.shipment_financials(uuid) to authenticated;
grant execute on function public.season_report(uuid, date, date) to authenticated;

alter table public.container_vgm enable row level security;
alter table public.shipment_documentation enable row level security;
revoke all on public.container_vgm, public.shipment_documentation from anon, authenticated;

grant select on public.container_vgm to authenticated;
grant insert (company_id, shipment_container_id, shipment_id, gross_mass_kg, method, weighbridge_ticket, weighed_on, signatory_name, status,
              submitted_on, accepted_on, rejection_reason, notes) on public.container_vgm to authenticated;
grant update (gross_mass_kg, method, weighbridge_ticket, weighed_on, signatory_name, status, submitted_on, accepted_on,
              rejection_reason, notes) on public.container_vgm to authenticated;
create policy container_vgm_select on public.container_vgm
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy container_vgm_insert on public.container_vgm
  for insert to authenticated
  with check (app.has_permission(company_id, 'documents.manage') or app.has_permission(company_id, 'containers.record'));
create policy container_vgm_update on public.container_vgm
  for update to authenticated
  using (app.has_permission(company_id, 'documents.manage') or app.has_permission(company_id, 'containers.record'))
  with check (app.has_permission(company_id, 'documents.manage') or app.has_permission(company_id, 'containers.record'));

grant select on public.shipment_documentation to authenticated;
grant insert (company_id, shipment_id, si_submitted_on, si_reference, draft_bl_received_on, draft_bl_approved_on, bl_issued_on,
              bl_release_type, notes) on public.shipment_documentation to authenticated;
grant update (si_submitted_on, si_reference, draft_bl_received_on, draft_bl_approved_on, bl_issued_on, bl_release_type, notes)
  on public.shipment_documentation to authenticated;
create policy shipment_documentation_select on public.shipment_documentation
  for select to authenticated using (app.has_permission(company_id, 'shipments.view'));
create policy shipment_documentation_insert on public.shipment_documentation
  for insert to authenticated with check (app.has_permission(company_id, 'documents.manage'));
create policy shipment_documentation_update on public.shipment_documentation
  for update to authenticated
  using (app.has_permission(company_id, 'documents.manage'))
  with check (app.has_permission(company_id, 'documents.manage'));
