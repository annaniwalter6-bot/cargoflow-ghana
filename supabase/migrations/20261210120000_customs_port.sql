-- Customs & Port (owner decisions 2026-12-09):
--   * records references, statuses and dates only — NO money (duty and port
--     charges are recorded later as shipment expenses, finance roles only);
--   * permits: FDA / GSA, EPA / phytosanitary, COCOBOD / export permits,
--     import licences / exemptions (plus "other");
--   * kept by documentation officers (+ Super Administrator and Managing
--     Director): compliance.manage; every staff role can view: compliance.view.
-- ICUMS / GPHA systems are not connected: everything is entered by staff.

-- ===========================================================================
-- 1. Customs declarations (ICUMS)
-- ===========================================================================
create table public.customs_declarations (
  id                     uuid primary key default gen_random_uuid(),
  company_id             uuid not null references public.companies (id) on delete cascade,
  shipment_id            uuid not null,
  declaration_type       text not null check (declaration_type in ('import', 'export', 'transit', 'other')),
  declaration_number     text check (declaration_number is null or char_length(btrim(declaration_number)) between 1 and 60),
  status                 text not null default 'draft' check (status in (
                           'draft', 'lodged', 'under_assessment', 'query', 'assessed', 'duty_paid', 'released', 'rejected', 'cancelled')),
  lodged_on              date,
  assessed_on            date,
  duty_paid_on           date,
  released_on            date,
  duty_receipt_reference text check (duty_receipt_reference is null or char_length(duty_receipt_reference) <= 60),
  query_details          text check (query_details is null or char_length(query_details) <= 1000),
  notes                  text check (notes is null or char_length(notes) <= 1000),
  created_by             uuid references public.profiles (id) on delete set null,
  updated_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  check (status <> 'query' or char_length(btrim(coalesce(query_details, ''))) > 0)
);
comment on table public.customs_declarations is 'ICUMS customs declarations per shipment: references, status and dates only (no amounts).';
create index customs_declarations_shipment_idx on public.customs_declarations (shipment_id, created_at desc);
create unique index customs_declarations_number_uidx
  on public.customs_declarations (company_id, upper(btrim(declaration_number)))
  where declaration_number is not null and status <> 'cancelled';

-- ===========================================================================
-- 2. Permits and certificates
-- ===========================================================================
create table public.shipment_permits (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id) on delete cascade,
  shipment_id    uuid not null,
  permit_type    text not null check (permit_type in (
                   'fda', 'gsa', 'epa', 'phytosanitary', 'cocobod', 'export_permit', 'import_permit', 'duty_exemption', 'other')),
  description    text check (description is null or char_length(description) <= 200),
  issuing_agency text check (issuing_agency is null or char_length(issuing_agency) <= 120),
  permit_number  text check (permit_number is null or char_length(btrim(permit_number)) between 1 and 60),
  status         text not null default 'required' check (status in ('required', 'applied', 'approved', 'rejected', 'expired', 'not_required')),
  applied_on     date,
  issued_on      date,
  expires_on     date,
  document_id    uuid references public.shipment_documents (id) on delete set null,
  notes          text check (notes is null or char_length(notes) <= 1000),
  created_by     uuid references public.profiles (id) on delete set null,
  updated_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  check (expires_on is null or issued_on is null or expires_on >= issued_on),
  check (permit_type <> 'other' or char_length(btrim(coalesce(description, ''))) >= 2)
);
comment on table public.shipment_permits is 'Permits, licences and certificates a shipment needs (FDA, GSA, EPA, phytosanitary, COCOBOD, ...).';
create index shipment_permits_shipment_idx on public.shipment_permits (shipment_id, created_at);
create index shipment_permits_expiry_idx on public.shipment_permits (company_id, expires_on) where status = 'approved';

-- ===========================================================================
-- 3. Port & release milestones (one row per shipment)
-- ===========================================================================
create table public.shipment_clearance (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  shipment_id          uuid not null unique,
  customs_released_on  date,
  port_charges_paid_on date,
  delivery_order_on    date,
  terminal_released_on date,
  gate_out_on          date,
  gate_in_on           date,
  loaded_on            date,
  notes                text check (notes is null or char_length(notes) <= 1000),
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade
);
comment on table public.shipment_clearance is 'Release dates per shipment: customs release, port charges paid, DO, terminal release, gate in/out, loaded. Dates only.';

-- ===========================================================================
-- 4. Guards
-- ===========================================================================
create function app.compliance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_uid uuid := (select auth.uid());
begin
  select status into v_status from public.shipments where id = new.shipment_id and company_id = new.company_id;
  if v_status = 'cancelled' then
    raise exception 'This case is cancelled; customs records can no longer change' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.shipment_id is distinct from old.shipment_id then
    raise exception 'A customs record cannot move to another shipment' using errcode = 'integrity_constraint_violation';
  end if;

  if tg_table_name in ('customs_declarations', 'shipment_permits') then
    if tg_op = 'INSERT' then
      new.created_by := v_uid;
      new.created_at := now();
    else
      new.created_by := old.created_by;
      new.created_at := old.created_at;
    end if;
  end if;
  new.updated_by := v_uid;

  if tg_table_name = 'customs_declarations' then
    new.declaration_number := nullif(upper(btrim(new.declaration_number)), '');
    -- Reaching a stage records its date (today in Ghana) unless one was given.
    if new.status in ('lodged', 'under_assessment', 'query', 'assessed', 'duty_paid', 'released') and new.lodged_on is null then
      new.lodged_on := app.today_gh();
    end if;
    if new.status in ('assessed', 'duty_paid', 'released') and new.assessed_on is null then
      new.assessed_on := app.today_gh();
    end if;
    if new.status in ('duty_paid', 'released') and new.duty_paid_on is null and new.declaration_type <> 'export' then
      new.duty_paid_on := app.today_gh();
    end if;
    if new.status = 'released' and new.released_on is null then
      new.released_on := app.today_gh();
    end if;
    if new.status <> 'draft' and new.declaration_number is null then
      raise exception 'Enter the ICUMS declaration number once it is lodged' using errcode = 'check_violation';
    end if;
  elsif tg_table_name = 'shipment_permits' then
    new.permit_number := nullif(btrim(new.permit_number), '');
    if new.status in ('applied', 'approved', 'rejected') and new.applied_on is null then
      new.applied_on := app.today_gh();
    end if;
    if new.status = 'approved' and new.issued_on is null then
      new.issued_on := app.today_gh();
    end if;
    if new.document_id is not null and not exists (
         select 1 from public.shipment_documents d where d.id = new.document_id and d.shipment_id = new.shipment_id) then
      raise exception 'The document belongs to another shipment' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger customs_declarations_guard before insert or update on public.customs_declarations
  for each row execute function app.compliance_guard();
create trigger shipment_permits_guard before insert or update on public.shipment_permits
  for each row execute function app.compliance_guard();
create trigger shipment_clearance_guard before insert or update on public.shipment_clearance
  for each row execute function app.compliance_guard();

create trigger customs_declarations_lock_company before update on public.customs_declarations
  for each row execute function app.prevent_company_change();
create trigger shipment_permits_lock_company before update on public.shipment_permits
  for each row execute function app.prevent_company_change();
create trigger shipment_clearance_lock_company before update on public.shipment_clearance
  for each row execute function app.prevent_company_change();

create trigger customs_declarations_set_updated_at before update on public.customs_declarations
  for each row execute function app.set_updated_at();
create trigger shipment_permits_set_updated_at before update on public.shipment_permits
  for each row execute function app.set_updated_at();
create trigger shipment_clearance_set_updated_at before update on public.shipment_clearance
  for each row execute function app.set_updated_at();

create trigger customs_declarations_audit after insert or update or delete on public.customs_declarations
  for each row execute function app.audit_row_change();
create trigger shipment_permits_audit after insert or update or delete on public.shipment_permits
  for each row execute function app.audit_row_change();
create trigger shipment_clearance_audit after insert or update or delete on public.shipment_clearance
  for each row execute function app.audit_row_change();

-- ===========================================================================
-- 5. Overview per shipment (security invoker function: the caller's RLS applies)
-- ===========================================================================
create function public.shipment_compliance(p_company_id uuid)
returns table (
  shipment_id uuid, company_id uuid, reference text, direction text, shipment_status text, client_id uuid, commodity text,
  eta date, etd date, declaration_id uuid, declaration_number text, declaration_status text, lodged_on date,
  customs_released_on date, port_charges_paid_on date, delivery_order_on date, terminal_released_on date,
  gate_out_on date, gate_in_on date, loaded_on date, permits_pending int, permits_approved int, permits_problem int,
  next_expiry date, stage text
)
language sql
stable
security invoker
set search_path = ''
as $$
select
  s.id as shipment_id,
  s.company_id,
  s.reference,
  s.direction,
  s.status as shipment_status,
  s.client_id,
  s.commodity,
  s.eta,
  s.etd,
  d.id as declaration_id,
  d.declaration_number,
  d.status as declaration_status,
  d.lodged_on,
  coalesce(c.customs_released_on, d.released_on) as customs_released_on,
  c.port_charges_paid_on,
  c.delivery_order_on,
  c.terminal_released_on,
  c.gate_out_on,
  c.gate_in_on,
  c.loaded_on,
  coalesce(p.pending, 0)::int as permits_pending,
  coalesce(p.approved, 0)::int as permits_approved,
  coalesce(p.problem, 0)::int as permits_problem,
  p.next_expiry,
  case
    when s.direction = 'import' and c.gate_out_on is not null then 'gated_out'
    when s.direction = 'export' and c.loaded_on is not null then 'loaded'
    when s.direction = 'import' and c.terminal_released_on is not null then 'port_released'
    when s.direction = 'export' and c.gate_in_on is not null then 'gated_in'
    when coalesce(c.customs_released_on, d.released_on) is not null or d.status = 'released' then 'customs_released'
    when d.status in ('query', 'rejected') then 'action_needed'
    when d.status = 'duty_paid' then 'duty_paid'
    when d.status in ('lodged', 'under_assessment', 'assessed') then 'declared'
    else 'not_declared'
  end as stage
from public.shipments s
left join lateral (
  select x.* from public.customs_declarations x
  where x.shipment_id = s.id and x.status <> 'cancelled'
  order by x.created_at desc
  limit 1
) d on true
left join public.shipment_clearance c on c.shipment_id = s.id
left join lateral (
  select
    count(*) filter (where y.status in ('required', 'applied')) as pending,
    count(*) filter (where y.status = 'approved') as approved,
    count(*) filter (where y.status in ('rejected', 'expired')
                        or (y.status = 'approved' and y.expires_on < app.today_gh())) as problem,
    min(y.expires_on) filter (where y.status = 'approved' and y.expires_on >= app.today_gh()) as next_expiry
  from public.shipment_permits y
  where y.shipment_id = s.id
) p on true
where s.company_id = p_company_id;
$$;
comment on function public.shipment_compliance(uuid) is 'Customs and release stage per shipment (latest active declaration, permits, release dates). Caller''s RLS applies.';

-- ===========================================================================
-- 6. Privileges and RLS
-- ===========================================================================
revoke all on function app.compliance_guard() from public, anon, authenticated;

alter table public.customs_declarations enable row level security;
alter table public.shipment_permits enable row level security;
alter table public.shipment_clearance enable row level security;
revoke all on public.customs_declarations, public.shipment_permits, public.shipment_clearance from anon, authenticated;
revoke all on function public.shipment_compliance(uuid) from public, anon;

grant select, delete on public.customs_declarations to authenticated;
grant insert (id, company_id, shipment_id, declaration_type, declaration_number, status, lodged_on, assessed_on, duty_paid_on,
              released_on, duty_receipt_reference, query_details, notes) on public.customs_declarations to authenticated;
grant update (declaration_type, declaration_number, status, lodged_on, assessed_on, duty_paid_on, released_on,
              duty_receipt_reference, query_details, notes) on public.customs_declarations to authenticated;

grant select, delete on public.shipment_permits to authenticated;
grant insert (id, company_id, shipment_id, permit_type, description, issuing_agency, permit_number, status, applied_on, issued_on,
              expires_on, document_id, notes) on public.shipment_permits to authenticated;
grant update (permit_type, description, issuing_agency, permit_number, status, applied_on, issued_on, expires_on, document_id, notes)
  on public.shipment_permits to authenticated;

grant select on public.shipment_clearance to authenticated;
grant insert (company_id, shipment_id, customs_released_on, port_charges_paid_on, delivery_order_on, terminal_released_on,
              gate_out_on, gate_in_on, loaded_on, notes) on public.shipment_clearance to authenticated;
grant update (customs_released_on, port_charges_paid_on, delivery_order_on, terminal_released_on, gate_out_on, gate_in_on,
              loaded_on, notes) on public.shipment_clearance to authenticated;

grant execute on function public.shipment_compliance(uuid) to authenticated;

create policy customs_declarations_select on public.customs_declarations
  for select to authenticated using (app.has_permission(company_id, 'compliance.view'));
create policy customs_declarations_insert on public.customs_declarations
  for insert to authenticated with check (app.has_permission(company_id, 'compliance.manage'));
create policy customs_declarations_update on public.customs_declarations
  for update to authenticated
  using (app.has_permission(company_id, 'compliance.manage'))
  with check (app.has_permission(company_id, 'compliance.manage'));
create policy customs_declarations_delete on public.customs_declarations
  for delete to authenticated using (app.has_permission(company_id, 'compliance.manage'));

create policy shipment_permits_select on public.shipment_permits
  for select to authenticated using (app.has_permission(company_id, 'compliance.view'));
create policy shipment_permits_insert on public.shipment_permits
  for insert to authenticated with check (app.has_permission(company_id, 'compliance.manage'));
create policy shipment_permits_update on public.shipment_permits
  for update to authenticated
  using (app.has_permission(company_id, 'compliance.manage'))
  with check (app.has_permission(company_id, 'compliance.manage'));
create policy shipment_permits_delete on public.shipment_permits
  for delete to authenticated using (app.has_permission(company_id, 'compliance.manage'));

create policy shipment_clearance_select on public.shipment_clearance
  for select to authenticated using (app.has_permission(company_id, 'compliance.view'));
create policy shipment_clearance_insert on public.shipment_clearance
  for insert to authenticated with check (app.has_permission(company_id, 'compliance.manage'));
create policy shipment_clearance_update on public.shipment_clearance
  for update to authenticated
  using (app.has_permission(company_id, 'compliance.manage'))
  with check (app.has_permission(company_id, 'compliance.manage'));
