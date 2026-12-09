/** Client-safe invoice row returned by `portal_list_invoices()`. */
export type PortalInvoice = {
  id: string;
  client_id: string;
  client_name: string;
  invoice_number: string;
  shipment_id: string | null;
  shipment_reference: string | null;
  currency: string;
  issue_date: string | null;
  due_date: string | null;
  subtotal_services: number;
  subtotal_disbursements: number;
  tax_total: number;
  total: number;
  amount_paid: number;
  balance_due: number | null;
  status: string;
};
