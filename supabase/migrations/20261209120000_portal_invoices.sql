-- Phase 4, Task 5: client portal access to issued invoices.
--
-- Portal users have no RLS access to the finance tables (invoices, items,
-- payments, journals, expenses, suppliers…) and this migration does not add
-- any. Instead, like portal_list_shipments(), these SECURITY DEFINER functions
-- return a client-safe projection of the caller's own invoices only:
--   * only clients linked to the caller (app.portal_client_ids());
--   * only issued invoices (issued, partially paid, paid, voided) — never
--     draft, pending approval or approved-but-unissued;
--   * no internal columns: drafted/approved/issued by, rejection reasons,
--     exchange rates, journal links, ledger accounts, deposit accounts,
--     reversal reasons.
-- Staff get nothing from these functions (they have no portal client ids).

create function app.portal_visible_invoice_statuses()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['issued', 'partially_paid', 'paid', 'voided']::text[] $$;

-- ---------------------------------------------------------------------------
-- Invoice list / header
-- ---------------------------------------------------------------------------
create function public.portal_list_invoices()
returns table (
  id uuid, client_id uuid, client_name text, invoice_number text,
  shipment_id uuid, shipment_reference text, currency text,
  issue_date date, due_date date,
  subtotal_services numeric, subtotal_disbursements numeric, tax_total numeric,
  total numeric, amount_paid numeric, balance_due numeric, status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.client_id, c.name, i.invoice_number,
         i.shipment_id, s.reference, i.currency::text,
         i.issue_date, i.due_date,
         i.subtotal_services, i.subtotal_disbursements, i.tax_total,
         i.total, i.amount_paid, i.balance_due, i.status
  from public.invoices i
  join public.clients c on c.id = i.client_id
  left join public.shipments s on s.id = i.shipment_id
  where i.client_id in (select app.portal_client_ids())
    and i.status = any (app.portal_visible_invoice_statuses())
    and i.invoice_number is not null
  order by i.issue_date desc nulls last, i.invoice_number desc;
$$;

create function public.portal_get_invoice(p_invoice_id uuid)
returns table (
  id uuid, client_id uuid, invoice_number text, status text, currency text,
  issue_date date, due_date date, notes text,
  subtotal_services numeric, subtotal_disbursements numeric, tax_total numeric,
  total numeric, amount_paid numeric, balance_due numeric,
  shipment_reference text, shipment_commodity text, shipment_direction text,
  client_name text, client_code text, client_email text, client_phone text, client_address text, client_tin text,
  company_name text, company_legal_name text, company_address text, company_phone text, company_email text, company_tin text
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.client_id, i.invoice_number, i.status, i.currency::text,
         i.issue_date, i.due_date, i.notes,
         i.subtotal_services, i.subtotal_disbursements, i.tax_total,
         i.total, i.amount_paid, i.balance_due,
         s.reference, s.commodity, s.direction,
         c.name, c.client_code, c.email, c.phone, c.address, c.tin,
         co.name, co.legal_name, co.address, co.phone, co.email, co.tin
  from public.invoices i
  join public.clients c on c.id = i.client_id
  join public.companies co on co.id = i.company_id
  left join public.shipments s on s.id = i.shipment_id
  where i.id = p_invoice_id
    and i.client_id in (select app.portal_client_ids())
    and i.status = any (app.portal_visible_invoice_statuses())
    and i.invoice_number is not null;
$$;

-- ---------------------------------------------------------------------------
-- Lines and their tax breakdown (as computed and stored by the database)
-- ---------------------------------------------------------------------------
create function public.portal_invoice_lines(p_invoice_id uuid)
returns table (
  id uuid, item_type text, description text, quantity numeric, unit_price numeric,
  amount numeric, tax_code text, tax_name text, tax_amount numeric, sort_order integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select it.id, it.item_type, it.description, it.quantity, it.unit_price,
         it.amount, tc.code, tc.name, it.tax_amount, it.sort_order
  from public.invoice_items it
  join public.invoices i on i.id = it.invoice_id
  left join public.tax_codes tc on tc.id = it.tax_code_id
  where it.invoice_id = p_invoice_id
    and i.client_id in (select app.portal_client_ids())
    and i.status = any (app.portal_visible_invoice_statuses())
    and i.invoice_number is not null
  order by it.sort_order, it.created_at;
$$;

create function public.portal_invoice_taxes(p_invoice_id uuid)
returns table (item_id uuid, component text, rate numeric, amount numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select t.item_id, t.component, t.rate, t.amount
  from public.invoice_item_taxes t
  join public.invoice_items it on it.id = t.item_id
  join public.invoices i on i.id = it.invoice_id
  where it.invoice_id = p_invoice_id
    and i.client_id in (select app.portal_client_ids())
    and i.status = any (app.portal_visible_invoice_statuses())
    and i.invoice_number is not null;
$$;

-- ---------------------------------------------------------------------------
-- Payment history (receipts applied to the client's issued invoices)
-- ---------------------------------------------------------------------------
create function public.portal_invoice_payments(p_invoice_id uuid)
returns table (
  receipt_number text, received_on date, method text, reference text,
  amount numeric, reversed boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.receipt_number, p.received_on, p.method, p.reference,
         a.amount, (a.reversed_at is not null or p.status = 'reversed')
  from public.payment_allocations a
  join public.client_payments p on p.id = a.payment_id
  join public.invoices i on i.id = a.invoice_id
  where a.invoice_id = p_invoice_id
    and i.client_id in (select app.portal_client_ids())
    and p.client_id = i.client_id
    and i.status = any (app.portal_visible_invoice_statuses())
    and i.invoice_number is not null
  order by p.received_on, p.receipt_number;
$$;

create function public.portal_list_payments()
returns table (
  receipt_number text, client_name text, received_on date, method text, reference text,
  amount numeric, currency text, status text, applied_to text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.receipt_number, c.name, p.received_on, p.method, p.reference,
         p.amount, p.currency::text, p.status,
         (select string_agg(i.invoice_number, ', ' order by i.invoice_number)
            from public.payment_allocations a
            join public.invoices i on i.id = a.invoice_id
           where a.payment_id = p.id and a.reversed_at is null and i.invoice_number is not null)
  from public.client_payments p
  join public.clients c on c.id = p.client_id
  where p.client_id in (select app.portal_client_ids())
  order by p.received_on desc, p.receipt_number desc;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function app.portal_visible_invoice_statuses() from public, anon;
grant execute on function app.portal_visible_invoice_statuses() to authenticated, service_role;

revoke all on function public.portal_list_invoices(), public.portal_get_invoice(uuid),
  public.portal_invoice_lines(uuid), public.portal_invoice_taxes(uuid),
  public.portal_invoice_payments(uuid), public.portal_list_payments()
from public, anon;
grant execute on function public.portal_list_invoices(), public.portal_get_invoice(uuid),
  public.portal_invoice_lines(uuid), public.portal_invoice_taxes(uuid),
  public.portal_invoice_payments(uuid), public.portal_list_payments()
to authenticated;
