-- CargoFlow Ghana — Phase 2, migration G: shipment / milestone supporting documents.
--
-- Files live in the PRIVATE Storage bucket `shipment-documents` at
--   <company_id>/<shipment_id>/<random>-<file name>
-- Storage RLS checks the company and shipment from the path; the metadata row
-- in public.shipment_documents is registered after the upload.

create table public.shipment_documents (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null,
  shipment_id   uuid not null,
  milestone_id  uuid,
  document_type text not null check (document_type in (
                  'bill_of_lading', 'commercial_invoice', 'packing_list', 'certificate_of_origin',
                  'customs_declaration', 'delivery_order', 'release_order', 'permit', 'photo', 'other')),
  title         text not null check (char_length(btrim(title)) between 2 and 200),
  storage_path  text not null unique check (char_length(storage_path) <= 500),
  file_name     text not null check (char_length(file_name) between 1 and 255),
  content_type  text not null check (char_length(content_type) <= 100),
  size_bytes    bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
  uploaded_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  foreign key (shipment_id, company_id) references public.shipments (id, company_id) on delete cascade,
  foreign key (milestone_id, company_id) references public.shipment_milestones (id, company_id) on delete set null (milestone_id)
);
create index shipment_documents_shipment_idx on public.shipment_documents (shipment_id, created_at);
create index shipment_documents_milestone_idx on public.shipment_documents (milestone_id);

create function app.shipment_documents_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if split_part(new.storage_path, '/', 1) <> new.company_id::text
       or split_part(new.storage_path, '/', 2) <> new.shipment_id::text then
      raise exception 'Storage path does not match the shipment' using errcode = 'check_violation';
    end if;
    if new.milestone_id is not null and not exists (
         select 1 from public.shipment_milestones m where m.id = new.milestone_id and m.shipment_id = new.shipment_id) then
      raise exception 'Milestone belongs to another shipment' using errcode = 'check_violation';
    end if;
    new.uploaded_by := (select auth.uid());
    new.created_at := now();
  elsif tg_op = 'UPDATE' then
    if new.storage_path is distinct from old.storage_path or new.shipment_id is distinct from old.shipment_id
       or new.uploaded_by is distinct from old.uploaded_by or new.size_bytes is distinct from old.size_bytes
       or new.file_name is distinct from old.file_name or new.content_type is distinct from old.content_type then
      raise exception 'Only the title, type and milestone of a document can be changed'
        using errcode = 'integrity_constraint_violation';
    end if;
    if new.milestone_id is not null and new.milestone_id is distinct from old.milestone_id and not exists (
         select 1 from public.shipment_milestones m where m.id = new.milestone_id and m.shipment_id = new.shipment_id) then
      raise exception 'Milestone belongs to another shipment' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger shipment_documents_guard before insert or update on public.shipment_documents
  for each row execute function app.shipment_documents_guard();
create trigger shipment_documents_lock_company before update on public.shipment_documents
  for each row execute function app.prevent_company_change();
create trigger shipment_documents_audit after insert or update or delete on public.shipment_documents
  for each row execute function app.audit_row_change();

revoke all on function app.shipment_documents_guard() from public, anon;

alter table public.shipment_documents enable row level security;
revoke all on public.shipment_documents from anon, authenticated;
grant select, delete on public.shipment_documents to authenticated;
grant insert (company_id, shipment_id, milestone_id, document_type, title, storage_path, file_name, content_type, size_bytes)
  on public.shipment_documents to authenticated;
grant update (milestone_id, document_type, title) on public.shipment_documents to authenticated;

create policy shipment_documents_select on public.shipment_documents
  for select to authenticated using (app.has_permission(company_id, 'documents.view'));
create policy shipment_documents_insert on public.shipment_documents
  for insert to authenticated with check (app.has_permission(company_id, 'documents.manage'));
create policy shipment_documents_update on public.shipment_documents
  for update to authenticated
  using (app.has_permission(company_id, 'documents.manage'))
  with check (app.has_permission(company_id, 'documents.manage'));
create policy shipment_documents_delete on public.shipment_documents
  for delete to authenticated using (app.has_permission(company_id, 'documents.manage'));

-- ===========================================================================
-- Storage bucket and object policies
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shipment-documents', 'shipment-documents', false, 20971520, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/msword', 'text/csv'])
on conflict (id) do nothing;

-- Path → company + shipment, and the caller's permission on that company.
create function app.can_access_shipment_object(p_name text, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shipments s
    where s.company_id = app.try_uuid(split_part(p_name, '/', 1))
      and s.id = app.try_uuid(split_part(p_name, '/', 2))
      and app.has_permission(s.company_id, p_permission)
  );
$$;
revoke all on function app.can_access_shipment_object(text, text) from public, anon;
grant execute on function app.can_access_shipment_object(text, text) to authenticated, service_role;

create policy shipment_documents_object_read on storage.objects
  for select to authenticated
  using (bucket_id = 'shipment-documents' and app.can_access_shipment_object(name, 'documents.view'));
create policy shipment_documents_object_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shipment-documents' and app.can_access_shipment_object(name, 'documents.manage'));
create policy shipment_documents_object_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'shipment-documents' and app.can_access_shipment_object(name, 'documents.manage'));
