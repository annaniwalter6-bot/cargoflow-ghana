-- CargoFlow Ghana — Phase 2, migration F: staff tasks.
--
-- tasks.manage holders create, assign and edit tasks. The assignee can
-- progress and complete their own task (status only). Overdue = due date
-- passed and status open / in progress.

create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 3 and 200),
  description  text check (description is null or char_length(description) <= 2000),
  shipment_id  uuid,
  assigned_to  uuid references public.profiles (id) on delete set null,
  due_at       timestamptz,
  priority     text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status       text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled')),
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  unique (id, company_id)
);
create index tasks_company_status_due_idx on public.tasks (company_id, status, due_at);
create index tasks_assignee_idx on public.tasks (assigned_to, status);
create index tasks_shipment_idx on public.tasks (shipment_id);

create function app.tasks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if v_uid is not null then new.created_by := v_uid; end if;
  else
    if new.created_by is distinct from old.created_by or new.shipment_id is distinct from old.shipment_id then
      raise exception 'created_by and shipment cannot be changed' using errcode = 'integrity_constraint_violation';
    end if;
    -- Assignees without tasks.manage may only change the status of their own task.
    if v_uid is not null and not app.has_permission(new.company_id, 'tasks.manage') then
      if old.assigned_to is distinct from v_uid
         or (to_jsonb(new) - 'status' - 'updated_at' - 'completed_at' - 'completed_by')
            <> (to_jsonb(old) - 'status' - 'updated_at' - 'completed_at' - 'completed_by') then
        raise exception 'You can only update the status of tasks assigned to you' using errcode = 'insufficient_privilege';
      end if;
      if new.status = 'cancelled' then
        raise exception 'Only managers can cancel tasks' using errcode = 'insufficient_privilege';
      end if;
    end if;
  end if;

  if new.assigned_to is not null
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and not app.is_active_member(new.company_id, new.assigned_to) then
    raise exception 'The assignee must be an active member of this company' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'done' then
      new.completed_at := now();
      new.completed_by := v_uid;
    else
      new.completed_at := null;
      new.completed_by := null;
    end if;
  else
    new.completed_at := old.completed_at;
    new.completed_by := old.completed_by;
  end if;
  return new;
end;
$$;

create trigger tasks_guard before insert or update on public.tasks
  for each row execute function app.tasks_guard();
create trigger tasks_set_updated_at before update on public.tasks
  for each row execute function app.set_updated_at();
create trigger tasks_lock_company before update on public.tasks
  for each row execute function app.prevent_company_change();
create trigger tasks_audit after insert or update or delete on public.tasks
  for each row execute function app.audit_row_change();

revoke all on function app.tasks_guard() from public, anon;

alter table public.tasks enable row level security;
revoke all on public.tasks from anon, authenticated;
grant select, delete on public.tasks to authenticated;
grant insert (company_id, title, description, shipment_id, assigned_to, due_at, priority, status) on public.tasks to authenticated;
grant update (title, description, assigned_to, due_at, priority, status) on public.tasks to authenticated;

create policy tasks_select on public.tasks
  for select to authenticated
  using (app.has_permission(company_id, 'tasks.view')
         or (assigned_to = (select auth.uid()) and app.is_company_member(company_id)));
create policy tasks_insert on public.tasks
  for insert to authenticated with check (app.has_permission(company_id, 'tasks.manage'));
create policy tasks_update on public.tasks
  for update to authenticated
  using (app.has_permission(company_id, 'tasks.manage')
         or (assigned_to = (select auth.uid()) and app.is_company_member(company_id)))
  with check (app.has_permission(company_id, 'tasks.manage')
         or (assigned_to = (select auth.uid()) and app.is_company_member(company_id)));
create policy tasks_delete on public.tasks
  for delete to authenticated using (app.has_permission(company_id, 'tasks.manage'));
