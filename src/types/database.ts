
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "alert_events": {
                  Row: {
                    "actor_id": string | null,"booking_request_id": string | null,"claimed_at": string | null,"company_id": string,"container_id": string | null,"created_at": string,"id": number,"kind": string,"shipment_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"booking_request_id"?: string | null,"claimed_at"?: string | null,"company_id": string,"container_id"?: string | null,"created_at"?: string,"id"?: never,"kind": string,"shipment_id"?: string | null
                  }
                  Update: {
                    "actor_id"?: string | null,"booking_request_id"?: string | null,"claimed_at"?: string | null,"company_id"?: string,"container_id"?: string | null,"created_at"?: string,"id"?: never,"kind"?: string,"shipment_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alert_events_booking_request_id_fkey"
      columns: ["booking_request_id"]
isOneToOne: false
      referencedRelation: "booking_requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alert_events_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alert_events_container_id_fkey"
      columns: ["container_id"]
isOneToOne: false
      referencedRelation: "containers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alert_events_shipment_id_fkey"
      columns: ["shipment_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"company_id": string | null,"created_at": string,"entity_id": string | null,"entity_type": string | null,"id": number,"is_financial": boolean | null,"metadata": NonNullable<Json>,"new_data": Json | null,"old_data": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"company_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"is_financial"?: never,"metadata"?: NonNullable<Json>,"new_data"?: Json | null,"old_data"?: Json | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"company_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"is_financial"?: never,"metadata"?: NonNullable<Json>,"new_data"?: Json | null,"old_data"?: Json | null
                  }
                  Relationships: [
                    
                  ]
                },"booking_request_counters": {
                  Row: {
                    "company_id": string,"last_value": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"last_value": number,"year": number
                  }
                  Update: {
                    "company_id"?: string,"last_value"?: number,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_request_counters_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_requests": {
                  Row: {
                    "cancelled_at": string | null,"cargo_address": string | null,"client_id": string,"client_notes": string | null,"commodity": string,"company_id": string,"container_count": number | null,"container_size": string | null,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decline_reason": string | null,"direction": string,"final_destination": string | null,"gross_weight_kg": number | null,"handled_by": string | null,"id": string,"load_type": string,"picked_up_at": string | null,"port_of_discharge": string,"port_of_loading": string,"preferred_date": string | null,"request_number": string,"shipment_id": string | null,"status": string,"submission_id": string | null,"submitted_at": string,"submitted_by": string | null,"updated_at": string,"volume_cbm": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"cargo_address"?: string | null,"client_id": string,"client_notes"?: string | null,"commodity": string,"company_id": string,"container_count"?: number | null,"container_size"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decline_reason"?: string | null,"direction": string,"final_destination"?: string | null,"gross_weight_kg"?: number | null,"handled_by"?: string | null,"id"?: string,"load_type": string,"picked_up_at"?: string | null,"port_of_discharge": string,"port_of_loading": string,"preferred_date"?: string | null,"request_number"?: string,"shipment_id"?: string | null,"status"?: string,"submission_id"?: string | null,"submitted_at"?: string,"submitted_by"?: string | null,"updated_at"?: string,"volume_cbm"?: number | null
                  }
                  Update: {
                    "cancelled_at"?: string | null,"cargo_address"?: string | null,"client_id"?: string,"client_notes"?: string | null,"commodity"?: string,"company_id"?: string,"container_count"?: number | null,"container_size"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decline_reason"?: string | null,"direction"?: string,"final_destination"?: string | null,"gross_weight_kg"?: number | null,"handled_by"?: string | null,"id"?: string,"load_type"?: string,"picked_up_at"?: string | null,"port_of_discharge"?: string,"port_of_loading"?: string,"preferred_date"?: string | null,"request_number"?: string,"shipment_id"?: string | null,"status"?: string,"submission_id"?: string | null,"submitted_at"?: string,"submitted_by"?: string | null,"updated_at"?: string,"volume_cbm"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_requests_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "booking_requests_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_requests_handled_by_fkey"
      columns: ["handled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_requests_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "booking_requests_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"client_contacts": {
                  Row: {
                    "client_id": string,"company_id": string,"created_at": string,"email": string | null,"full_name": string,"id": string,"is_primary": boolean,"job_title": string | null,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"company_id": string,"created_at"?: string,"email"?: string | null,"full_name": string,"id"?: string,"is_primary"?: boolean,"job_title"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"company_id"?: string,"created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"is_primary"?: boolean,"job_title"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_contacts_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"client_credit_terms": {
                  Row: {
                    "client_id": string,"company_id": string,"created_at": string,"credit_limit": number | null,"currency": string,"notes": string | null,"payment_terms_days": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"company_id": string,"created_at"?: string,"credit_limit"?: number | null,"currency"?: string,"notes"?: string | null,"payment_terms_days": number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "client_id"?: string,"company_id"?: string,"created_at"?: string,"credit_limit"?: number | null,"currency"?: string,"notes"?: string | null,"payment_terms_days"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_credit_terms_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "client_credit_terms_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"client_payments": {
                  Row: {
                    "amount": number,"client_id": string,"company_id": string,"created_at": string,"created_by": string | null,"currency": string,"deposit_account_id": string,"exchange_rate": number | null,"id": string,"journal_entry_id": string | null,"method": string,"notes": string | null,"receipt_number": string,"received_on": string,"reference": string | null,"reversal_entry_id": string | null,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"status": string,"submission_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"client_id": string,"company_id": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"deposit_account_id": string,"exchange_rate"?: number | null,"id"?: string,"journal_entry_id"?: string | null,"method": string,"notes"?: string | null,"receipt_number"?: string,"received_on": string,"reference"?: string | null,"reversal_entry_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"status"?: string,"submission_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"client_id"?: string,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"deposit_account_id"?: string,"exchange_rate"?: number | null,"id"?: string,"journal_entry_id"?: string | null,"method"?: string,"notes"?: string | null,"receipt_number"?: string,"received_on"?: string,"reference"?: string | null,"reversal_entry_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"status"?: string,"submission_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_payments_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "client_payments_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_payments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_payments_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "client_payments_deposit_account_id_company_id_fkey"
      columns: ["deposit_account_id","company_id"]
isOneToOne: false
      referencedRelation: "ledger_accounts"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "client_payments_journal_entry_id_company_id_fkey"
      columns: ["journal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "client_payments_reversal_entry_id_company_id_fkey"
      columns: ["reversal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "client_payments_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"client_portal_users": {
                  Row: {
                    "client_id": string,"company_id": string,"contact_id": string | null,"created_at": string,"created_by": string | null,"id": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"company_id": string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"status"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "client_id"?: string,"company_id"?: string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_portal_users_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "client_portal_users_contact_id_company_id_fkey"
      columns: ["contact_id","company_id"]
isOneToOne: false
      referencedRelation: "client_contacts"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "client_portal_users_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_portal_users_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "address": string | null,"client_code": string | null,"client_kind": string,"client_type": string,"company_id": string,"created_at": string,"created_by": string | null,"email": string | null,"id": string,"name": string,"notes": string | null,"phone": string | null,"status": string,"tin": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"client_code"?: string | null,"client_kind"?: string,"client_type"?: string,"company_id": string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"status"?: string,"tin"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"client_code"?: string | null,"client_kind"?: string,"client_type"?: string,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"status"?: string,"tin"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clients_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clients_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"companies": {
                  Row: {
                    "address": string | null,"base_currency": string,"created_at": string,"created_by": string | null,"email": string | null,"id": string,"legal_name": string | null,"name": string,"phone": string | null,"status": string,"status_changed_at": string | null,"status_reason": string | null,"tin": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"base_currency"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"legal_name"?: string | null,"name": string,"phone"?: string | null,"status"?: string,"status_changed_at"?: string | null,"status_reason"?: string | null,"tin"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"base_currency"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"legal_name"?: string | null,"name"?: string,"phone"?: string | null,"status"?: string,"status_changed_at"?: string | null,"status_reason"?: string | null,"tin"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "companies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"client_id": string | null,"company_id": string,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"kind": string,"revoked_at": string | null,"role_id": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"client_id"?: string | null,"company_id": string,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"kind": string,"revoked_at"?: string | null,"role_id"?: string | null,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"client_id"?: string | null,"company_id"?: string,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"kind"?: string,"revoked_at"?: string | null,"role_id"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_invitations_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_invitations_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "company_invitations_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_invitations_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_members": {
                  Row: {
                    "company_id": string,"created_at": string,"id": string,"invited_by": string | null,"role_id": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"role_id": string,"status"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"role_id"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_members_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_members_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_members_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"container_events": {
                  Row: {
                    "company_id": string,"container_id": string,"created_at": string,"event_type": string,"id": number,"location": string | null,"notes": string | null,"occurred_at": string,"recorded_by": string | null,"shipment_id": string | null,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"container_id": string,"created_at"?: string,"event_type": string,"id"?: never,"location"?: string | null,"notes"?: string | null,"occurred_at": string,"recorded_by"?: string | null,"shipment_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "company_id"?: string,"container_id"?: string,"created_at"?: string,"event_type"?: string,"id"?: never,"location"?: string | null,"notes"?: string | null,"occurred_at"?: string,"recorded_by"?: string | null,"shipment_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "container_events_container_id_company_id_fkey"
      columns: ["container_id","company_id"]
isOneToOne: false
      referencedRelation: "containers"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "container_events_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "container_events_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "container_events_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"container_vgm": {
                  Row: {
                    "accepted_on": string | null,"company_id": string,"created_at": string,"created_by": string | null,"gross_mass_kg": number | null,"id": string,"method": string | null,"notes": string | null,"rejection_reason": string | null,"shipment_container_id": string,"shipment_id": string,"signatory_name": string | null,"status": string,"submitted_on": string | null,"updated_at": string,"updated_by": string | null,"weighbridge_ticket": string | null,"weighed_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_on"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"gross_mass_kg"?: number | null,"id"?: string,"method"?: string | null,"notes"?: string | null,"rejection_reason"?: string | null,"shipment_container_id": string,"shipment_id": string,"signatory_name"?: string | null,"status"?: string,"submitted_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"weighbridge_ticket"?: string | null,"weighed_on"?: string | null
                  }
                  Update: {
                    "accepted_on"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"gross_mass_kg"?: number | null,"id"?: string,"method"?: string | null,"notes"?: string | null,"rejection_reason"?: string | null,"shipment_container_id"?: string,"shipment_id"?: string,"signatory_name"?: string | null,"status"?: string,"submitted_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"weighbridge_ticket"?: string | null,"weighed_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "container_vgm_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "container_vgm_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "container_vgm_shipment_container_id_company_id_fkey"
      columns: ["shipment_container_id","company_id"]
isOneToOne: false
      referencedRelation: "shipment_container_tracking"
      referencedColumns: ["shipment_container_id","company_id"]
    },{
      foreignKeyName: "container_vgm_shipment_container_id_company_id_fkey"
      columns: ["shipment_container_id","company_id"]
isOneToOne: false
      referencedRelation: "shipment_containers"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "container_vgm_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "container_vgm_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"containers": {
                  Row: {
                    "company_id": string,"container_number": string,"created_at": string,"created_by": string | null,"id": string,"notes": string | null,"ownership": string,"shipping_line_id": string | null,"size_type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"container_number": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"notes"?: string | null,"ownership"?: string,"shipping_line_id"?: string | null,"size_type": string,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"container_number"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"notes"?: string | null,"ownership"?: string,"shipping_line_id"?: string | null,"size_type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "containers_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "containers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "containers_shipping_line_id_company_id_fkey"
      columns: ["shipping_line_id","company_id"]
isOneToOne: false
      referencedRelation: "shipping_lines"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"currencies": {
                  Row: {
                    "code": string,"is_active": boolean,"minor_units": number,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"is_active"?: boolean,"minor_units"?: number,"name": string
                  }
                  Update: {
                    "code"?: string,"is_active"?: boolean,"minor_units"?: number,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"customs_declarations": {
                  Row: {
                    "assessed_on": string | null,"company_id": string,"created_at": string,"created_by": string | null,"declaration_number": string | null,"declaration_type": string,"duty_paid_on": string | null,"duty_receipt_reference": string | null,"id": string,"lodged_on": string | null,"notes": string | null,"query_details": string | null,"released_on": string | null,"shipment_id": string,"status": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assessed_on"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"declaration_number"?: string | null,"declaration_type": string,"duty_paid_on"?: string | null,"duty_receipt_reference"?: string | null,"id"?: string,"lodged_on"?: string | null,"notes"?: string | null,"query_details"?: string | null,"released_on"?: string | null,"shipment_id": string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "assessed_on"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"declaration_number"?: string | null,"declaration_type"?: string,"duty_paid_on"?: string | null,"duty_receipt_reference"?: string | null,"id"?: string,"lodged_on"?: string | null,"notes"?: string | null,"query_details"?: string | null,"released_on"?: string | null,"shipment_id"?: string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "customs_declarations_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customs_declarations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customs_declarations_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "customs_declarations_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"document_sequences": {
                  Row: {
                    "company_id": string,"doc_type": string,"last_value": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"doc_type": string,"last_value"?: number,"year": number
                  }
                  Update: {
                    "company_id"?: string,"doc_type"?: string,"last_value"?: number,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_sequences_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"exchange_rates": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string | null,"effective_on": string,"from_currency": string,"id": number,"notes": string | null,"rate": number,"source": string,"to_currency": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by"?: string | null,"effective_on": string,"from_currency": string,"id"?: never,"notes"?: string | null,"rate": number,"source"?: string,"to_currency": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string | null,"effective_on"?: string,"from_currency"?: string,"id"?: never,"notes"?: string | null,"rate"?: number,"source"?: string,"to_currency"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exchange_rates_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exchange_rates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exchange_rates_from_currency_fkey"
      columns: ["from_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "exchange_rates_to_currency_fkey"
      columns: ["to_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"expense_categories": {
                  Row: {
                    "company_id": string,"created_at": string,"id": string,"is_active": boolean,"is_disbursement_default": boolean,"ledger_account_id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_disbursement_default"?: boolean,"ledger_account_id": string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_disbursement_default"?: boolean,"ledger_account_id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_categories_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_categories_ledger_account_id_company_id_fkey"
      columns: ["ledger_account_id","company_id"]
isOneToOne: false
      referencedRelation: "ledger_accounts"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount": number,"category_id": string,"client_id": string | null,"company_id": string,"created_at": string,"created_by": string | null,"currency": string,"description": string,"exchange_rate": number | null,"expense_number": string,"id": string,"incurred_on": string,"is_disbursement": boolean,"journal_entry_id": string | null,"paid_from_account_id": string | null,"reference": string | null,"reversal_entry_id": string | null,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"shipment_id": string | null,"status": string,"supplier_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category_id": string,"client_id"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description": string,"exchange_rate"?: number | null,"expense_number"?: string,"id"?: string,"incurred_on": string,"is_disbursement"?: boolean,"journal_entry_id"?: string | null,"paid_from_account_id"?: string | null,"reference"?: string | null,"reversal_entry_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"shipment_id"?: string | null,"status"?: string,"supplier_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"category_id"?: string,"client_id"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string,"exchange_rate"?: number | null,"expense_number"?: string,"id"?: string,"incurred_on"?: string,"is_disbursement"?: boolean,"journal_entry_id"?: string | null,"paid_from_account_id"?: string | null,"reference"?: string | null,"reversal_entry_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"shipment_id"?: string | null,"status"?: string,"supplier_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_category_id_company_id_fkey"
      columns: ["category_id","company_id"]
isOneToOne: false
      referencedRelation: "expense_categories"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "expenses_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "expenses_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "expenses_journal_entry_id_company_id_fkey"
      columns: ["journal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "expenses_paid_from_account_id_company_id_fkey"
      columns: ["paid_from_account_id","company_id"]
isOneToOne: false
      referencedRelation: "ledger_accounts"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "expenses_reversal_entry_id_company_id_fkey"
      columns: ["reversal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "expenses_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "expenses_supplier_id_company_id_fkey"
      columns: ["supplier_id","company_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"invoice_item_taxes": {
                  Row: {
                    "amount": number,"company_id": string,"component": string,"id": number,"item_id": string,"rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"company_id": string,"component": string,"id"?: never,"item_id": string,"rate": number
                  }
                  Update: {
                    "amount"?: number,"company_id"?: string,"component"?: string,"id"?: never,"item_id"?: string,"rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_item_taxes_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_item_taxes_item_id_company_id_fkey"
      columns: ["item_id","company_id"]
isOneToOne: false
      referencedRelation: "invoice_items"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"invoice_items": {
                  Row: {
                    "account_id": string,"amount": number | null,"company_id": string,"created_at": string,"description": string,"id": string,"invoice_id": string,"item_type": string,"quantity": number,"sort_order": number,"tax_amount": number,"tax_code_id": string | null,"tax_date": string | null,"unit_price": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount"?: never,"company_id": string,"created_at"?: string,"description": string,"id"?: string,"invoice_id": string,"item_type": string,"quantity"?: number,"sort_order"?: number,"tax_amount"?: number,"tax_code_id"?: string | null,"tax_date"?: string | null,"unit_price": number,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"amount"?: never,"company_id"?: string,"created_at"?: string,"description"?: string,"id"?: string,"invoice_id"?: string,"item_type"?: string,"quantity"?: number,"sort_order"?: number,"tax_amount"?: number,"tax_code_id"?: string | null,"tax_date"?: string | null,"unit_price"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_items_account_id_company_id_fkey"
      columns: ["account_id","company_id"]
isOneToOne: false
      referencedRelation: "ledger_accounts"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "invoice_items_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_items_invoice_id_company_id_fkey"
      columns: ["invoice_id","company_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "invoice_items_tax_code_fk"
      columns: ["tax_code_id","company_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "amount_paid": number,"approved_at": string | null,"approved_by": string | null,"balance_due": number | null,"client_id": string,"company_id": string,"created_at": string,"currency": string,"drafted_by": string | null,"due_date": string | null,"exchange_rate": number | null,"id": string,"invoice_number": string | null,"issue_date": string | null,"issued_at": string | null,"issued_by": string | null,"journal_entry_id": string | null,"notes": string | null,"rejection_reason": string | null,"shipment_id": string | null,"status": string,"submitted_at": string | null,"subtotal_disbursements": number,"subtotal_services": number,"tax_total": number,"total": number,"updated_at": string,"void_journal_entry_id": string | null,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paid"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"balance_due"?: never,"client_id": string,"company_id": string,"created_at"?: string,"currency"?: string,"drafted_by"?: string | null,"due_date"?: string | null,"exchange_rate"?: number | null,"id"?: string,"invoice_number"?: string | null,"issue_date"?: string | null,"issued_at"?: string | null,"issued_by"?: string | null,"journal_entry_id"?: string | null,"notes"?: string | null,"rejection_reason"?: string | null,"shipment_id"?: string | null,"status"?: string,"submitted_at"?: string | null,"subtotal_disbursements"?: number,"subtotal_services"?: number,"tax_total"?: number,"total"?: number,"updated_at"?: string,"void_journal_entry_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "amount_paid"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"balance_due"?: never,"client_id"?: string,"company_id"?: string,"created_at"?: string,"currency"?: string,"drafted_by"?: string | null,"due_date"?: string | null,"exchange_rate"?: number | null,"id"?: string,"invoice_number"?: string | null,"issue_date"?: string | null,"issued_at"?: string | null,"issued_by"?: string | null,"journal_entry_id"?: string | null,"notes"?: string | null,"rejection_reason"?: string | null,"shipment_id"?: string | null,"status"?: string,"submitted_at"?: string | null,"subtotal_disbursements"?: number,"subtotal_services"?: number,"tax_total"?: number,"total"?: number,"updated_at"?: string,"void_journal_entry_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "invoices_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "invoices_drafted_by_fkey"
      columns: ["drafted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_issued_by_fkey"
      columns: ["issued_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_journal_entry_id_company_id_fkey"
      columns: ["journal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "invoices_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "invoices_void_journal_entry_id_company_id_fkey"
      columns: ["void_journal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "invoices_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"journal_entries": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string | null,"currency": string,"description": string,"entry_date": string,"entry_number": string | null,"exchange_rate": number,"id": string,"posted_at": string | null,"posted_by": string | null,"reversal_of_id": string | null,"reversed_by_entry_id": string | null,"source_id": string | null,"source_type": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by"?: string | null,"currency": string,"description": string,"entry_date": string,"entry_number"?: string | null,"exchange_rate"?: number,"id"?: string,"posted_at"?: string | null,"posted_by"?: string | null,"reversal_of_id"?: string | null,"reversed_by_entry_id"?: string | null,"source_id"?: string | null,"source_type"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string,"entry_date"?: string,"entry_number"?: string | null,"exchange_rate"?: number,"id"?: string,"posted_at"?: string | null,"posted_by"?: string | null,"reversal_of_id"?: string | null,"reversed_by_entry_id"?: string | null,"source_id"?: string | null,"source_type"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "journal_entries_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_entries_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_entries_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "journal_entries_posted_by_fkey"
      columns: ["posted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_entries_reversal_of_id_company_id_fkey"
      columns: ["reversal_of_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "journal_entries_reversed_by_entry_id_company_id_fkey"
      columns: ["reversed_by_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"journal_lines": {
                  Row: {
                    "account_id": string,"client_id": string | null,"company_id": string,"credit": number,"debit": number,"description": string | null,"entry_id": string,"id": number,"shipment_id": string | null,"supplier_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"client_id"?: string | null,"company_id": string,"credit"?: number,"debit"?: number,"description"?: string | null,"entry_id": string,"id"?: never,"shipment_id"?: string | null,"supplier_id"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"client_id"?: string | null,"company_id"?: string,"credit"?: number,"debit"?: number,"description"?: string | null,"entry_id"?: string,"id"?: never,"shipment_id"?: string | null,"supplier_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "journal_lines_account_id_company_id_fkey"
      columns: ["account_id","company_id"]
isOneToOne: false
      referencedRelation: "ledger_accounts"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "journal_lines_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "journal_lines_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_lines_entry_id_company_id_fkey"
      columns: ["entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "journal_lines_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "journal_lines_supplier_id_company_id_fkey"
      columns: ["supplier_id","company_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"ledger_accounts": {
                  Row: {
                    "account_type": string,"code": string,"company_id": string,"created_at": string,"description": string | null,"id": string,"is_active": boolean,"name": string,"system_key": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_type": string,"code": string,"company_id": string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"system_key"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "account_type"?: string,"code"?: string,"company_id"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"system_key"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ledger_accounts_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"milestone_templates": {
                  Row: {
                    "company_id": string,"created_at": string,"description": string | null,"direction": string,"id": string,"is_active": boolean,"is_required": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"description"?: string | null,"direction": string,"id"?: string,"is_active"?: boolean,"is_required"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"description"?: string | null,"direction"?: string,"id"?: string,"is_active"?: boolean,"is_required"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "milestone_templates_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"mps_berthing_reports": {
                  Row: {
                    "created_at": string,"email_received_at": string | null,"file_name": string | null,"generated_at": string,"id": number,"issues": NonNullable<Json>,"rows": NonNullable<Json>,"source_reference": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email_received_at"?: string | null,"file_name"?: string | null,"generated_at": string,"id"?: never,"issues"?: NonNullable<Json>,"rows": NonNullable<Json>,"source_reference": string
                  }
                  Update: {
                    "created_at"?: string,"email_received_at"?: string | null,"file_name"?: string | null,"generated_at"?: string,"id"?: never,"issues"?: NonNullable<Json>,"rows"?: NonNullable<Json>,"source_reference"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payment_allocations": {
                  Row: {
                    "amount": number,"company_id": string,"created_at": string,"created_by": string | null,"fx_journal_entry_id": string | null,"id": string,"invoice_id": string,"payment_id": string,"reversed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"company_id": string,"created_at"?: string,"created_by"?: string | null,"fx_journal_entry_id"?: string | null,"id"?: string,"invoice_id": string,"payment_id": string,"reversed_at"?: string | null
                  }
                  Update: {
                    "amount"?: number,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"fx_journal_entry_id"?: string | null,"id"?: string,"invoice_id"?: string,"payment_id"?: string,"reversed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_allocations_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_allocations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_allocations_fx_journal_entry_id_company_id_fkey"
      columns: ["fx_journal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "payment_allocations_invoice_id_company_id_fkey"
      columns: ["invoice_id","company_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "payment_allocations_payment_id_company_id_fkey"
      columns: ["payment_id","company_id"]
isOneToOne: false
      referencedRelation: "client_payments"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"permissions": {
                  Row: {
                    "category": string,"description": string,"is_financial": boolean,"key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"description": string,"is_financial"?: boolean,"key": string
                  }
                  Update: {
                    "category"?: string,"description"?: string,"is_financial"?: boolean,"key"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_admins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string,"email_alerts": boolean,"full_name": string,"id": string,"is_active": boolean,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string,"email_alerts"?: boolean,"full_name"?: string,"id": string,"is_active"?: boolean,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"email_alerts"?: boolean,"full_name"?: string,"id"?: string,"is_active"?: boolean,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"role_permissions": {
                  Row: {
                    "permission_key": string,"role_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "permission_key": string,"role_id": string
                  }
                  Update: {
                    "permission_key"?: string,"role_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_permissions_permission_key_fkey"
      columns: ["permission_key"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "role_permissions_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"roles": {
                  Row: {
                    "can_hold_financial": boolean,"created_at": string,"description": string,"id": string,"is_client": boolean,"key": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "can_hold_financial"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"is_client"?: boolean,"key": string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "can_hold_financial"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"is_client"?: boolean,"key"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"schedule_import_runs": {
                  Row: {
                    "company_id": string,"created_at": string,"email_received_at": string | null,"file_name": string | null,"generated_at": string | null,"id": number,"inserted": number,"issues": NonNullable<Json>,"message": string | null,"row_count": number,"shipments_updated": number,"source": string,"source_reference": string,"status": string,"unchanged": number,"updated": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"email_received_at"?: string | null,"file_name"?: string | null,"generated_at"?: string | null,"id"?: never,"inserted"?: number,"issues"?: NonNullable<Json>,"message"?: string | null,"row_count"?: number,"shipments_updated"?: number,"source": string,"source_reference": string,"status": string,"unchanged"?: number,"updated"?: number
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"email_received_at"?: string | null,"file_name"?: string | null,"generated_at"?: string | null,"id"?: never,"inserted"?: number,"issues"?: NonNullable<Json>,"message"?: string | null,"row_count"?: number,"shipments_updated"?: number,"source"?: string,"source_reference"?: string,"status"?: string,"unchanged"?: number,"updated"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedule_import_runs_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"shipment_clearance": {
                  Row: {
                    "company_id": string,"created_at": string,"customs_released_on": string | null,"delivery_order_on": string | null,"gate_in_on": string | null,"gate_out_on": string | null,"id": string,"loaded_on": string | null,"notes": string | null,"port_charges_paid_on": string | null,"shipment_id": string,"terminal_released_on": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"customs_released_on"?: string | null,"delivery_order_on"?: string | null,"gate_in_on"?: string | null,"gate_out_on"?: string | null,"id"?: string,"loaded_on"?: string | null,"notes"?: string | null,"port_charges_paid_on"?: string | null,"shipment_id": string,"terminal_released_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"customs_released_on"?: string | null,"delivery_order_on"?: string | null,"gate_in_on"?: string | null,"gate_out_on"?: string | null,"id"?: string,"loaded_on"?: string | null,"notes"?: string | null,"port_charges_paid_on"?: string | null,"shipment_id"?: string,"terminal_released_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_clearance_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_clearance_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_clearance_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"shipment_containers": {
                  Row: {
                    "company_id": string,"container_id": string,"created_at": string,"created_by": string | null,"demurrage_free_days": number | null,"detention_free_days": number | null,"id": string,"seal_number": string | null,"shipment_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"container_id": string,"created_at"?: string,"created_by"?: string | null,"demurrage_free_days"?: number | null,"detention_free_days"?: number | null,"id"?: string,"seal_number"?: string | null,"shipment_id": string,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"container_id"?: string,"created_at"?: string,"created_by"?: string | null,"demurrage_free_days"?: number | null,"detention_free_days"?: number | null,"id"?: string,"seal_number"?: string | null,"shipment_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_containers_container_id_company_id_fkey"
      columns: ["container_id","company_id"]
isOneToOne: false
      referencedRelation: "containers"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_containers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_containers_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"shipment_documentation": {
                  Row: {
                    "bl_issued_on": string | null,"bl_release_type": string | null,"company_id": string,"created_at": string,"draft_bl_approved_on": string | null,"draft_bl_received_on": string | null,"id": string,"notes": string | null,"shipment_id": string,"si_reference": string | null,"si_submitted_on": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bl_issued_on"?: string | null,"bl_release_type"?: string | null,"company_id": string,"created_at"?: string,"draft_bl_approved_on"?: string | null,"draft_bl_received_on"?: string | null,"id"?: string,"notes"?: string | null,"shipment_id": string,"si_reference"?: string | null,"si_submitted_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "bl_issued_on"?: string | null,"bl_release_type"?: string | null,"company_id"?: string,"created_at"?: string,"draft_bl_approved_on"?: string | null,"draft_bl_received_on"?: string | null,"id"?: string,"notes"?: string | null,"shipment_id"?: string,"si_reference"?: string | null,"si_submitted_on"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_documentation_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_documentation_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_documentation_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"shipment_documents": {
                  Row: {
                    "client_visible": boolean,"company_id": string,"content_type": string,"created_at": string,"document_type": string,"file_name": string,"id": string,"milestone_id": string | null,"shipment_id": string,"size_bytes": number,"storage_path": string,"title": string,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_visible"?: boolean,"company_id": string,"content_type": string,"created_at"?: string,"document_type": string,"file_name": string,"id"?: string,"milestone_id"?: string | null,"shipment_id": string,"size_bytes": number,"storage_path": string,"title": string,"uploaded_by"?: string | null
                  }
                  Update: {
                    "client_visible"?: boolean,"company_id"?: string,"content_type"?: string,"created_at"?: string,"document_type"?: string,"file_name"?: string,"id"?: string,"milestone_id"?: string | null,"shipment_id"?: string,"size_bytes"?: number,"storage_path"?: string,"title"?: string,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_documents_milestone_id_company_id_fkey"
      columns: ["milestone_id","company_id"]
isOneToOne: false
      referencedRelation: "shipment_milestones"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_documents_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"shipment_milestone_events": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string | null,"from_status": string | null,"id": number,"milestone_id": string,"note": string | null,"responsible_id": string | null,"shipment_id": string,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by"?: string | null,"from_status"?: string | null,"id"?: never,"milestone_id": string,"note"?: string | null,"responsible_id"?: string | null,"shipment_id": string,"to_status": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string | null,"from_status"?: string | null,"id"?: never,"milestone_id"?: string,"note"?: string | null,"responsible_id"?: string | null,"shipment_id"?: string,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_milestone_events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_milestone_events_milestone_id_company_id_fkey"
      columns: ["milestone_id","company_id"]
isOneToOne: false
      referencedRelation: "shipment_milestones"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"shipment_milestones": {
                  Row: {
                    "company_id": string,"completed_at": string | null,"completed_by": string | null,"created_at": string,"description": string | null,"due_on": string | null,"id": string,"is_required": boolean,"name": string,"notes": string | null,"responsible_id": string | null,"shipment_id": string,"sort_order": number,"started_at": string | null,"status": string,"template_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"description"?: string | null,"due_on"?: string | null,"id"?: string,"is_required"?: boolean,"name": string,"notes"?: string | null,"responsible_id"?: string | null,"shipment_id": string,"sort_order"?: number,"started_at"?: string | null,"status"?: string,"template_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"description"?: string | null,"due_on"?: string | null,"id"?: string,"is_required"?: boolean,"name"?: string,"notes"?: string | null,"responsible_id"?: string | null,"shipment_id"?: string,"sort_order"?: number,"started_at"?: string | null,"status"?: string,"template_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_milestones_completed_by_fkey"
      columns: ["completed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_milestones_responsible_id_fkey"
      columns: ["responsible_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_milestones_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_milestones_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "milestone_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"shipment_parties": {
                  Row: {
                    "company_id": string,"contact_person": string | null,"created_at": string,"created_by": string | null,"email": string | null,"id": string,"name": string,"notes": string | null,"phone": string | null,"role": string,"shipment_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"contact_person"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"role": string,"shipment_id": string,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"contact_person"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"role"?: string,"shipment_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_parties_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_parties_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_parties_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"shipment_permits": {
                  Row: {
                    "applied_on": string | null,"company_id": string,"created_at": string,"created_by": string | null,"description": string | null,"document_id": string | null,"expires_on": string | null,"id": string,"issued_on": string | null,"issuing_agency": string | null,"notes": string | null,"permit_number": string | null,"permit_type": string,"shipment_id": string,"status": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_on"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"document_id"?: string | null,"expires_on"?: string | null,"id"?: string,"issued_on"?: string | null,"issuing_agency"?: string | null,"notes"?: string | null,"permit_number"?: string | null,"permit_type": string,"shipment_id": string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "applied_on"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"document_id"?: string | null,"expires_on"?: string | null,"id"?: string,"issued_on"?: string | null,"issuing_agency"?: string | null,"notes"?: string | null,"permit_number"?: string | null,"permit_type"?: string,"shipment_id"?: string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_permits_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_permits_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_permits_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "shipment_documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_permits_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_permits_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"shipment_reference_counters": {
                  Row: {
                    "company_id": string,"direction": string,"last_value": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"direction": string,"last_value"?: number,"year": number
                  }
                  Update: {
                    "company_id"?: string,"direction"?: string,"last_value"?: number,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_reference_counters_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"shipment_status_events": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string | null,"from_status": string | null,"id": number,"note": string | null,"shipment_id": string,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by"?: string | null,"from_status"?: string | null,"id"?: never,"note"?: string | null,"shipment_id": string,"to_status": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string | null,"from_status"?: string | null,"id"?: never,"note"?: string | null,"shipment_id"?: string,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipment_status_events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipment_status_events_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"shipments": {
                  Row: {
                    "assigned_to": string | null,"ata": string | null,"bill_of_lading_no": string | null,"booking_reference": string | null,"client_id": string,"commodity": string,"company_id": string,"completed_at": string | null,"created_at": string,"created_by": string | null,"direction": string,"eta": string | null,"etd": string | null,"final_destination": string | null,"gross_weight_kg": number | null,"id": string,"incoterm": string | null,"internal_notes": string | null,"load_type": string,"mode": string,"port_of_discharge": string | null,"port_of_loading": string | null,"priority": string,"quantity": number | null,"quantity_unit": string | null,"reference": string,"shipment_date": string | null,"shipping_line_id": string | null,"status": string,"updated_at": string,"vessel_name": string | null,"vessel_schedule_id": string | null,"volume_cbm": number | null,"voyage_number": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"ata"?: string | null,"bill_of_lading_no"?: string | null,"booking_reference"?: string | null,"client_id": string,"commodity": string,"company_id": string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"direction": string,"eta"?: string | null,"etd"?: string | null,"final_destination"?: string | null,"gross_weight_kg"?: number | null,"id"?: string,"incoterm"?: string | null,"internal_notes"?: string | null,"load_type": string,"mode"?: string,"port_of_discharge"?: string | null,"port_of_loading"?: string | null,"priority"?: string,"quantity"?: number | null,"quantity_unit"?: string | null,"reference"?: string,"shipment_date"?: string | null,"shipping_line_id"?: string | null,"status"?: string,"updated_at"?: string,"vessel_name"?: string | null,"vessel_schedule_id"?: string | null,"volume_cbm"?: number | null,"voyage_number"?: string | null
                  }
                  Update: {
                    "assigned_to"?: string | null,"ata"?: string | null,"bill_of_lading_no"?: string | null,"booking_reference"?: string | null,"client_id"?: string,"commodity"?: string,"company_id"?: string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"direction"?: string,"eta"?: string | null,"etd"?: string | null,"final_destination"?: string | null,"gross_weight_kg"?: number | null,"id"?: string,"incoterm"?: string | null,"internal_notes"?: string | null,"load_type"?: string,"mode"?: string,"port_of_discharge"?: string | null,"port_of_loading"?: string | null,"priority"?: string,"quantity"?: number | null,"quantity_unit"?: string | null,"reference"?: string,"shipment_date"?: string | null,"shipping_line_id"?: string | null,"status"?: string,"updated_at"?: string,"vessel_name"?: string | null,"vessel_schedule_id"?: string | null,"volume_cbm"?: number | null,"voyage_number"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipments_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipments_client_id_company_id_fkey"
      columns: ["client_id","company_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipments_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shipments_shipping_line_id_company_id_fkey"
      columns: ["shipping_line_id","company_id"]
isOneToOne: false
      referencedRelation: "shipping_lines"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipments_vessel_schedule_fk"
      columns: ["vessel_schedule_id","company_id"]
isOneToOne: false
      referencedRelation: "vessel_schedules"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"shipping_lines": {
                  Row: {
                    "company_id": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"scac_code": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"scac_code"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"scac_code"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipping_lines_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_payments": {
                  Row: {
                    "amount": number,"company_id": string,"created_at": string,"created_by": string | null,"currency": string,"exchange_rate": number | null,"id": string,"journal_entry_id": string | null,"method": string,"notes": string | null,"paid_from_account_id": string,"paid_on": string,"payment_number": string,"reference": string | null,"reversal_entry_id": string | null,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"status": string,"submission_id": string | null,"supplier_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"company_id": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"exchange_rate"?: number | null,"id"?: string,"journal_entry_id"?: string | null,"method": string,"notes"?: string | null,"paid_from_account_id": string,"paid_on": string,"payment_number"?: string,"reference"?: string | null,"reversal_entry_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"status"?: string,"submission_id"?: string | null,"supplier_id": string
                  }
                  Update: {
                    "amount"?: number,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"exchange_rate"?: number | null,"id"?: string,"journal_entry_id"?: string | null,"method"?: string,"notes"?: string | null,"paid_from_account_id"?: string,"paid_on"?: string,"payment_number"?: string,"reference"?: string | null,"reversal_entry_id"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"status"?: string,"submission_id"?: string | null,"supplier_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_payments_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "supplier_payments_journal_entry_id_company_id_fkey"
      columns: ["journal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "supplier_payments_paid_from_account_id_company_id_fkey"
      columns: ["paid_from_account_id","company_id"]
isOneToOne: false
      referencedRelation: "ledger_accounts"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "supplier_payments_reversal_entry_id_company_id_fkey"
      columns: ["reversal_entry_id","company_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "supplier_payments_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_supplier_id_company_id_fkey"
      columns: ["supplier_id","company_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"suppliers": {
                  Row: {
                    "address": string | null,"company_id": string,"created_at": string,"created_by": string | null,"email": string | null,"id": string,"is_active": boolean,"name": string,"notes": string | null,"payment_terms_days": number | null,"phone": string | null,"shipping_line_id": string | null,"supplier_type": string,"tin": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"notes"?: string | null,"payment_terms_days"?: number | null,"phone"?: string | null,"shipping_line_id"?: string | null,"supplier_type"?: string,"tin"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"notes"?: string | null,"payment_terms_days"?: number | null,"phone"?: string | null,"shipping_line_id"?: string | null,"supplier_type"?: string,"tin"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "suppliers_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "suppliers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "suppliers_shipping_line_id_company_id_fkey"
      columns: ["shipping_line_id","company_id"]
isOneToOne: false
      referencedRelation: "shipping_lines"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"system_settings": {
                  Row: {
                    "company_id": string,"created_at": string,"id": string,"key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"id"?: string,"key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"id"?: string,"key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "system_settings_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "system_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "assigned_to": string | null,"company_id": string,"completed_at": string | null,"completed_by": string | null,"created_at": string,"created_by": string | null,"description": string | null,"due_at": string | null,"id": string,"priority": string,"shipment_id": string | null,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"company_id": string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_at"?: string | null,"id"?: string,"priority"?: string,"shipment_id"?: string | null,"status"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "assigned_to"?: string | null,"company_id"?: string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_at"?: string | null,"id"?: string,"priority"?: string,"shipment_id"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_completed_by_fkey"
      columns: ["completed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"tax_codes": {
                  Row: {
                    "code": string,"company_id": string,"created_at": string,"description": string | null,"id": string,"is_active": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"company_id": string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"company_id"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_codes_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_rates": {
                  Row: {
                    "company_id": string,"component": string,"created_at": string,"created_by": string | null,"effective_from": string,"id": number,"rate": number,"tax_code_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"component": string,"created_at"?: string,"created_by"?: string | null,"effective_from": string,"id"?: never,"rate": number,"tax_code_id": string
                  }
                  Update: {
                    "company_id"?: string,"component"?: string,"created_at"?: string,"created_by"?: string | null,"effective_from"?: string,"id"?: never,"rate"?: number,"tax_code_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_rates_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tax_rates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tax_rates_tax_code_id_company_id_fkey"
      columns: ["tax_code_id","company_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"vessel_schedule_changes": {
                  Row: {
                    "change_type": string,"changed_at": string,"changed_by": string | null,"changed_fields": NonNullable<Json>,"company_id": string,"id": number,"schedule_id": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "change_type": string,"changed_at"?: string,"changed_by"?: string | null,"changed_fields"?: NonNullable<Json>,"company_id": string,"id"?: never,"schedule_id": string,"source": string
                  }
                  Update: {
                    "change_type"?: string,"changed_at"?: string,"changed_by"?: string | null,"changed_fields"?: NonNullable<Json>,"company_id"?: string,"id"?: never,"schedule_id"?: string,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vessel_schedule_changes_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vessel_schedule_changes_schedule_id_company_id_fkey"
      columns: ["schedule_id","company_id"]
isOneToOne: false
      referencedRelation: "vessel_schedules"
      referencedColumns: ["id","company_id"]
    }
                  ]
                },"vessel_schedules": {
                  Row: {
                    "ata": string | null,"atb": string | null,"atd": string | null,"berth": string | null,"berthing_status": string | null,"booking_cutoff": string | null,"company_id": string,"created_at": string,"created_by": string | null,"eta": string | null,"etb": string | null,"etd": string | null,"gate_closes": string | null,"id": string,"imo_number": string | null,"last_verified_at": string | null,"manifest_reference": string | null,"notes": string | null,"port": string,"service": string | null,"shipping_line_id": string | null,"source": string,"source_reference": string | null,"terminal": string | null,"updated_at": string,"vessel_name": string,"voyage_number": string,"voyage_out": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ata"?: string | null,"atb"?: string | null,"atd"?: string | null,"berth"?: string | null,"berthing_status"?: string | null,"booking_cutoff"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"eta"?: string | null,"etb"?: string | null,"etd"?: string | null,"gate_closes"?: string | null,"id"?: string,"imo_number"?: string | null,"last_verified_at"?: string | null,"manifest_reference"?: string | null,"notes"?: string | null,"port": string,"service"?: string | null,"shipping_line_id"?: string | null,"source"?: string,"source_reference"?: string | null,"terminal"?: string | null,"updated_at"?: string,"vessel_name": string,"voyage_number": string,"voyage_out"?: string | null
                  }
                  Update: {
                    "ata"?: string | null,"atb"?: string | null,"atd"?: string | null,"berth"?: string | null,"berthing_status"?: string | null,"booking_cutoff"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"eta"?: string | null,"etb"?: string | null,"etd"?: string | null,"gate_closes"?: string | null,"id"?: string,"imo_number"?: string | null,"last_verified_at"?: string | null,"manifest_reference"?: string | null,"notes"?: string | null,"port"?: string,"service"?: string | null,"shipping_line_id"?: string | null,"source"?: string,"source_reference"?: string | null,"terminal"?: string | null,"updated_at"?: string,"vessel_name"?: string,"voyage_number"?: string,"voyage_out"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vessel_schedules_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vessel_schedules_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vessel_schedules_shipping_line_id_company_id_fkey"
      columns: ["shipping_line_id","company_id"]
isOneToOne: false
      referencedRelation: "shipping_lines"
      referencedColumns: ["id","company_id"]
    }
                  ]
                }
          }
          Views: {
            "shipment_container_tracking": {
                  Row: {
                    "company_id": string,"container_id": string,"container_number": string,"demurrage_days": number | null,"demurrage_free_days": number | null,"demurrage_free_until": string | null,"demurrage_state": string | null,"detention_days": number | null,"detention_free_days": number | null,"detention_free_until": string | null,"detention_state": string | null,"direction": string,"discharged_at": string | null,"empty_collected_at": string | null,"empty_returned_at": string | null,"gate_in_at": string | null,"gate_out_at": string | null,"last_event": string | null,"loaded_at": string | null,"reference": string,"seal_number": string | null,"shipment_container_id": string,"shipment_id": string,"shipment_status": string,"size_type": string,"stuffed_at": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "shipment_containers_container_id_company_id_fkey"
      columns: ["container_id","company_id"]
isOneToOne: false
      referencedRelation: "containers"
      referencedColumns: ["id","company_id"]
    },{
      foreignKeyName: "shipment_containers_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
      referencedColumns: ["id","company_id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_booking_request":
{ Args: { "p_assigned_to"?: string,"p_booking_reference"?: string,"p_request_id": string,"p_shipping_line_id"?: string }; Returns: string
                           },
"accept_invitation":
{ Args: { "p_token": string }; Returns: Json
                           },
"allocate_client_payment":
{ Args: { "p_allocations": Json,"p_payment_id": string }; Returns: undefined
                           },
"am_i_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"approve_invoice":
{ Args: { "p_invoice_id": string }; Returns: undefined
                           },
"change_shipment_status":
{ Args: { "p_note"?: string,"p_shipment_id": string,"p_to_status": string }; Returns: undefined
                           },
"claim_alerts":
{ Args: { "p_token": string }; Returns: {
              "company_id": string,"company_name": string,"details": Json,"kind": string,"recipients": Json
            }[]
                           },
"client_portal_accounts":
{ Args: { "p_client_id": string }; Returns: {
              "created_at": string,"email": string,"full_name": string,"portal_user_id": string,"status": string
            }[]
                           },
"create_invitation":
{ Args: { "p_client_id"?: string,"p_company_id": string,"p_email": string,"p_kind": string,"p_role_key"?: string }; Returns: string
                           },
"create_my_company":
{ Args: { "p_address"?: string,"p_name": string,"p_phone"?: string,"p_tin"?: string }; Returns: string
                           },
"daily_alert_digest":
{ Args: { "p_token": string }; Returns: {
              "company_id": string,"company_name": string,"containers": Json,"email": string,"full_name": string,"invoices": Json
            }[]
                           },
"decline_booking_request":
{ Args: { "p_reason": string,"p_request_id": string }; Returns: undefined
                           },
"finance_dashboard":
{ Args: { "p_company_id": string,"p_from": string,"p_to": string }; Returns: Json
                           },
"get_invitation":
{ Args: { "p_token": string }; Returns: {
              "client_name": string,"company_name": string,"email": string,"kind": string,"role_name": string,"state": string
            }[]
                           },
"import_vessel_schedules":
{ Args: { "p_company_id": string,"p_rows": Json }; Returns: {
              "inserted": number,"updated": number
            }[]
                           },
"issue_invoice":
{ Args: { "p_exchange_rate"?: number,"p_invoice_id": string,"p_issue_date"?: string }; Returns: string
                           },
"log_audit_event":
{ Args: { "p_action": string,"p_company_id": string,"p_entity_id"?: string,"p_entity_type"?: string,"p_metadata"?: Json }; Returns: undefined
                           },
"my_workspace_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "company_id": string,"company_name": string,"company_status": string,"membership_status": string,"status_reason": string
            }[]
                           },
"pick_up_booking_request":
{ Args: { "p_request_id": string }; Returns: undefined
                           },
"platform_companies":
{ Args: Record<PropertyKey, never>; Returns: {
              "client_count": number,"created_at": string,"creator_email": string,"creator_name": string,"id": string,"name": string,"phone": string,"shipment_count": number,"staff_count": number,"status": string,"status_changed_at": string,"status_reason": string
            }[]
                           },
"platform_set_company_status":
{ Args: { "p_company_id": string,"p_reason"?: string,"p_status": string }; Returns: undefined
                           },
"portal_cancel_booking_request":
{ Args: { "p_request_id": string }; Returns: undefined
                           },
"portal_get_document":
{ Args: { "p_document_id": string }; Returns: {
              "company_id": string,"file_name": string,"id": string,"shipment_id": string,"storage_path": string
            }[]
                           },
"portal_get_invoice":
{ Args: { "p_invoice_id": string }; Returns: {
              "amount_paid": number,"balance_due": number,"client_address": string,"client_code": string,"client_email": string,"client_id": string,"client_name": string,"client_phone": string,"client_tin": string,"company_address": string,"company_email": string,"company_legal_name": string,"company_name": string,"company_phone": string,"company_tin": string,"currency": string,"due_date": string,"id": string,"invoice_number": string,"issue_date": string,"notes": string,"shipment_commodity": string,"shipment_direction": string,"shipment_reference": string,"status": string,"subtotal_disbursements": number,"subtotal_services": number,"tax_total": number,"total": number
            }[]
                           },
"portal_get_shipment":
{ Args: { "p_shipment_id": string }; Returns: {
              "ata": string,"bill_of_lading_no": string,"booking_reference": string,"client_name": string,"commodity": string,"company_address": string,"company_email": string,"company_legal_name": string,"company_name": string,"company_phone": string,"direction": string,"eta": string,"etd": string,"final_destination": string,"id": string,"load_type": string,"port_of_discharge": string,"port_of_loading": string,"quantity": number,"quantity_unit": string,"reference": string,"shipping_line": string,"status": string,"updated_at": string,"vessel_name": string,"voyage_number": string
            }[]
                           },
"portal_invoice_lines":
{ Args: { "p_invoice_id": string }; Returns: {
              "amount": number,"description": string,"id": string,"item_type": string,"quantity": number,"sort_order": number,"tax_amount": number,"tax_code": string,"tax_name": string,"unit_price": number
            }[]
                           },
"portal_invoice_payments":
{ Args: { "p_invoice_id": string }; Returns: {
              "amount": number,"method": string,"receipt_number": string,"received_on": string,"reference": string,"reversed": boolean
            }[]
                           },
"portal_invoice_taxes":
{ Args: { "p_invoice_id": string }; Returns: {
              "amount": number,"component": string,"item_id": string,"rate": number
            }[]
                           },
"portal_list_booking_requests":
{ Args: Record<PropertyKey, never>; Returns: {
              "cancelled_at": string,"cargo_address": string,"client_id": string,"client_name": string,"client_notes": string,"commodity": string,"container_count": number,"container_size": string,"decided_at": string,"decline_reason": string,"direction": string,"final_destination": string,"gross_weight_kg": number,"id": string,"load_type": string,"port_of_discharge": string,"port_of_loading": string,"preferred_date": string,"request_number": string,"shipment_id": string,"shipment_reference": string,"status": string,"submitted_at": string,"volume_cbm": number
            }[]
                           },
"portal_list_invoices":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount_paid": number,"balance_due": number,"client_id": string,"client_name": string,"currency": string,"due_date": string,"id": string,"invoice_number": string,"issue_date": string,"shipment_id": string,"shipment_reference": string,"status": string,"subtotal_disbursements": number,"subtotal_services": number,"tax_total": number,"total": number
            }[]
                           },
"portal_list_payments":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount": number,"applied_to": string,"client_name": string,"currency": string,"method": string,"receipt_number": string,"received_on": string,"reference": string,"status": string
            }[]
                           },
"portal_list_shipments":
{ Args: Record<PropertyKey, never>; Returns: {
              "ata": string,"booking_reference": string,"client_id": string,"commodity": string,"container_count": number,"direction": string,"eta": string,"etd": string,"final_destination": string,"id": string,"load_type": string,"milestones_completed": number,"milestones_total": number,"port_of_discharge": string,"port_of_loading": string,"quantity": number,"quantity_unit": string,"reference": string,"shipment_date": string,"status": string,"updated_at": string,"vessel_name": string,"voyage_number": string
            }[]
                           },
"portal_shipment_containers":
{ Args: { "p_shipment_id": string }; Returns: {
              "container_number": string,"last_event": string,"last_event_at": string,"last_location": string,"seal_number": string,"size_type": string
            }[]
                           },
"portal_shipment_documents":
{ Args: { "p_shipment_id": string }; Returns: {
              "content_type": string,"created_at": string,"document_type": string,"file_name": string,"id": string,"size_bytes": number,"title": string
            }[]
                           },
"portal_submit_booking_request":
{ Args: { "p_cargo_address"?: string,"p_client_id": string,"p_commodity": string,"p_container_count"?: number,"p_container_size"?: string,"p_direction": string,"p_final_destination"?: string,"p_gross_weight_kg"?: number,"p_load_type": string,"p_notes"?: string,"p_port_of_discharge": string,"p_port_of_loading": string,"p_preferred_date"?: string,"p_submission_id": string,"p_volume_cbm"?: number }; Returns: {
              "id": string,"request_number": string
            }[]
                           },
"post_journal_entry":
{ Args: { "p_entry_id": string }; Returns: string
                           },
"record_client_payment":
{ Args: { "p_allocations"?: Json,"p_amount": number,"p_client_id": string,"p_company_id": string,"p_currency": string,"p_deposit_account_id": string,"p_exchange_rate"?: number,"p_method": string,"p_notes"?: string,"p_received_on": string,"p_reference"?: string,"p_submission_id": string }; Returns: string
                           },
"record_depot_container":
{ Args: { "p_container_number": string,"p_event_type"?: string,"p_location"?: string,"p_notes"?: string,"p_seal_number"?: string,"p_shipment_id": string,"p_size_type": string }; Returns: string
                           },
"reject_invoice":
{ Args: { "p_invoice_id": string,"p_reason": string }; Returns: undefined
                           },
"reverse_client_payment":
{ Args: { "p_payment_id": string,"p_reason": string }; Returns: undefined
                           },
"reverse_expense":
{ Args: { "p_expense_id": string,"p_reason": string }; Returns: undefined
                           },
"reverse_journal_entry":
{ Args: { "p_entry_id": string,"p_reason": string }; Returns: string
                           },
"reverse_supplier_payment":
{ Args: { "p_payment_id": string,"p_reason": string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "p_invitation_id": string }; Returns: undefined
                           },
"season_report":
{ Args: { "p_company_id": string,"p_from": string,"p_to": string }; Returns: Json
                           },
"shipment_compliance":
{ Args: { "p_company_id": string }; Returns: {
              "client_id": string,"commodity": string,"company_id": string,"customs_released_on": string,"declaration_id": string,"declaration_number": string,"declaration_status": string,"delivery_order_on": string,"direction": string,"eta": string,"etd": string,"gate_in_on": string,"gate_out_on": string,"loaded_on": string,"lodged_on": string,"next_expiry": string,"permits_approved": number,"permits_pending": number,"permits_problem": number,"port_charges_paid_on": string,"reference": string,"shipment_id": string,"shipment_status": string,"stage": string,"terminal_released_on": string
            }[]
                           },
"shipment_financials":
{ Args: { "p_shipment_id": string }; Returns: Json
                           },
"submit_invoice":
{ Args: { "p_invoice_id": string }; Returns: undefined
                           },
"supplier_balances":
{ Args: { "p_company_id": string }; Returns: {
              "email": string,"is_active": boolean,"last_payment_on": string,"name": string,"oldest_unpaid_due": string,"overdue_base": number,"owed_base": number,"payment_terms_days": number,"phone": string,"supplier_id": string,"supplier_type": string,"unpaid_bills": number
            }[]
                           },
"supplier_open_bills":
{ Args: { "p_company_id": string,"p_supplier_id"?: string }; Returns: {
              "amount": number,"amount_base": number,"currency": string,"description": string,"due_on": string,"expense_id": string,"expense_number": string,"incurred_on": string,"reference": string,"shipment_id": string,"shipment_reference": string,"supplier_id": string,"unpaid_base": number
            }[]
                           },
"void_invoice":
{ Args: { "p_invoice_id": string,"p_reason": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
