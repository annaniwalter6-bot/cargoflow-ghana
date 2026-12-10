-- Client portal: shipment detail, container numbers and shipment documents.
--
-- Owner decision 2026-12-10: once container numbers are recorded, staff and the
-- client both see them, and every document uploaded on a shipment is visible
-- to that shipment's client (record keeping under each booking / B/L).
--
-- Like portal_list_shipments() and the portal invoice functions, these are
-- client-safe SECURITY DEFINER functions: portal users get no RLS access to the
-- underlying tables. A portal user sees only shipments of their own client(s),
-- never cancelled ones, and nothing financial (no money columns here).

-- ---------------------------------------------------------------------------
-- 1. Access check
-- ---------------------------------------------------------------------------
create function app.portal_can_read_shipment(p_shipment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shipments s
    where s.id = p_shipment_id
      and s.status <> 'cancelled'
      and s.client_id in (select app.portal_client_ids())
  );
$$;
comment on function app.portal_can_read_shipment(uuid) is
  'True when the caller is a portal user of the shipment''s client and the shipment is not cancelled.';

-- ---------------------------------------------------------------------------
-- 2. Shipment detail (operational fields only)
-- ---------------------------------------------------------------------------
create function public.portal_get_shipment(p_shipment_id uuid)
returns table (
  id uuid, reference text, direction text, load_type text, status text,
  booking_reference text, bill_of_lading_no text, commodity text, quantity integer, quantity_unit text,
  shipping_line text, vessel_name text, voyage_number text,
  port_of_loading text, port_of_discharge text, final_destination text,
  etd date, eta date, ata date, updated_at timestamptz,
  client_name text, company_name text, company_legal_name text, company_address text, company_phone text, company_email text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.reference, s.direction, s.load_type, s.status,
         s.booking_reference, s.bill_of_lading_no, s.commodity, s.quantity, s.quantity_unit,
         sl.name, s.vessel_name, s.voyage_number,
         s.port_of_loading, s.port_of_discharge, s.final_destination,
         s.etd, s.eta, s.ata, s.updated_at,
         c.name, co.name, co.legal_name, co.address, co.phone, co.email
  from public.shipments s
  join public.clients c on c.id = s.client_id
  join public.companies co on co.id = s.company_id
  left join public.shipping_lines sl on sl.id = s.shipping_line_id
  where s.id = p_shipment_id
    and app.portal_can_read_shipment(s.id);
$$;

-- ---------------------------------------------------------------------------
-- 3. Containers: number, size, seal and latest movement
-- ---------------------------------------------------------------------------
create function public.portal_shipment_containers(p_shipment_id uuid)
returns table (
  container_number text, size_type text, seal_number text,
  last_event text, last_event_at timestamptz, last_location text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.container_number, c.size_type, sc.seal_number, le.event_type, le.occurred_at, le.location
  from public.shipment_containers sc
  join public.containers c on c.id = sc.container_id
  left join lateral (
    select e.event_type, e.occurred_at, e.location
    from public.container_events e
    where e.container_id = sc.container_id
      and e.shipment_id = sc.shipment_id
      and e.voided_at is null
    order by e.occurred_at desc, e.id desc
    limit 1
  ) le on true
  where sc.shipment_id = p_shipment_id
    and app.portal_can_read_shipment(p_shipment_id)
  order by c.container_number;
$$;

-- ---------------------------------------------------------------------------
-- 4. Documents: every document uploaded on the shipment
-- ---------------------------------------------------------------------------
create function public.portal_shipment_documents(p_shipment_id uuid)
returns table (
  id uuid, document_type text, title text, file_name text, content_type text, size_bytes bigint, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.document_type, d.title, d.file_name, d.content_type, d.size_bytes, d.created_at
  from public.shipment_documents d
  where d.shipment_id = p_shipment_id
    and app.portal_can_read_shipment(p_shipment_id)
  order by d.created_at desc;
$$;

-- One document, for the download route (which then asks Storage for a signed URL).
create function public.portal_get_document(p_document_id uuid)
returns table (id uuid, company_id uuid, shipment_id uuid, storage_path text, file_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.company_id, d.shipment_id, d.storage_path, d.file_name
  from public.shipment_documents d
  where d.id = p_document_id
    and app.portal_can_read_shipment(d.shipment_id);
$$;

-- ---------------------------------------------------------------------------
-- 5. Storage: portal users may read (sign) the files of their shipments' documents
-- ---------------------------------------------------------------------------
create function app.portal_can_read_document_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shipment_documents d
    where d.storage_path = p_name
      and app.portal_can_read_shipment(d.shipment_id)
  );
$$;

create policy shipment_documents_object_portal_read on storage.objects
  for select to authenticated
  using (bucket_id = 'shipment-documents' and app.portal_can_read_document_object(name));

-- ---------------------------------------------------------------------------
-- 6. Privileges
-- ---------------------------------------------------------------------------
revoke all on function app.portal_can_read_shipment(uuid), app.portal_can_read_document_object(text) from public, anon;
grant execute on function app.portal_can_read_shipment(uuid), app.portal_can_read_document_object(text) to authenticated, service_role;

revoke all on function public.portal_get_shipment(uuid), public.portal_shipment_containers(uuid),
  public.portal_shipment_documents(uuid), public.portal_get_document(uuid) from public, anon;
grant execute on function public.portal_get_shipment(uuid), public.portal_shipment_containers(uuid),
  public.portal_shipment_documents(uuid), public.portal_get_document(uuid) to authenticated;
