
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
            "audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"company_id": string | null,"created_at": string,"entity_id": string | null,"entity_type": string | null,"id": number,"metadata": NonNullable<Json>,"new_data": Json | null,"old_data": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"company_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"metadata"?: NonNullable<Json>,"new_data"?: Json | null,"old_data"?: Json | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"company_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"metadata"?: NonNullable<Json>,"new_data"?: Json | null,"old_data"?: Json | null
                  }
                  Relationships: [
                    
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
                    "address": string | null,"client_code": string | null,"client_type": string,"company_id": string,"created_at": string,"created_by": string | null,"email": string | null,"id": string,"name": string,"notes": string | null,"phone": string | null,"status": string,"tin": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"client_code"?: string | null,"client_type"?: string,"company_id": string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"status"?: string,"tin"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"client_code"?: string | null,"client_type"?: string,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"status"?: string,"tin"?: string | null,"updated_at"?: string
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
                    "address": string | null,"base_currency": string,"created_at": string,"email": string | null,"id": string,"legal_name": string | null,"name": string,"phone": string | null,"tin": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"base_currency"?: string,"created_at"?: string,"email"?: string | null,"id"?: string,"legal_name"?: string | null,"name": string,"phone"?: string | null,"tin"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"base_currency"?: string,"created_at"?: string,"email"?: string | null,"id"?: string,"legal_name"?: string | null,"name"?: string,"phone"?: string | null,"tin"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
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
                },"containers": {
                  Row: {
                    "company_id": string,"container_number": string,"created_at": string,"created_by": string | null,"discharged_on": string | null,"empty_returned_on": string | null,"free_days": number | null,"gate_out_on": string | null,"id": string,"seal_number": string | null,"shipment_id": string,"size_type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"container_number": string,"created_at"?: string,"created_by"?: string | null,"discharged_on"?: string | null,"empty_returned_on"?: string | null,"free_days"?: number | null,"gate_out_on"?: string | null,"id"?: string,"seal_number"?: string | null,"shipment_id": string,"size_type": string,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"container_number"?: string,"created_at"?: string,"created_by"?: string | null,"discharged_on"?: string | null,"empty_returned_on"?: string | null,"free_days"?: number | null,"gate_out_on"?: string | null,"id"?: string,"seal_number"?: string | null,"shipment_id"?: string,"size_type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "containers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "containers_shipment_id_company_id_fkey"
      columns: ["shipment_id","company_id"]
isOneToOne: false
      referencedRelation: "shipments"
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
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string,"full_name": string,"id": string,"is_active": boolean,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string,"full_name"?: string,"id": string,"is_active"?: boolean,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"phone"?: string | null,"updated_at"?: string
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
                    "assigned_to": string | null,"ata": string | null,"bill_of_lading_no": string | null,"cargo_description": string | null,"client_id": string,"company_id": string,"created_at": string,"created_by": string | null,"direction": string,"eta": string | null,"etd": string | null,"gross_weight_kg": number | null,"id": string,"incoterm": string | null,"internal_notes": string | null,"load_type": string,"mode": string,"package_count": number | null,"port_of_discharge": string | null,"port_of_loading": string | null,"reference": string,"status": string,"updated_at": string,"vessel_name": string | null,"volume_cbm": number | null,"voyage_number": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"ata"?: string | null,"bill_of_lading_no"?: string | null,"cargo_description"?: string | null,"client_id": string,"company_id": string,"created_at"?: string,"created_by"?: string | null,"direction": string,"eta"?: string | null,"etd"?: string | null,"gross_weight_kg"?: number | null,"id"?: string,"incoterm"?: string | null,"internal_notes"?: string | null,"load_type": string,"mode"?: string,"package_count"?: number | null,"port_of_discharge"?: string | null,"port_of_loading"?: string | null,"reference": string,"status"?: string,"updated_at"?: string,"vessel_name"?: string | null,"volume_cbm"?: number | null,"voyage_number"?: string | null
                  }
                  Update: {
                    "assigned_to"?: string | null,"ata"?: string | null,"bill_of_lading_no"?: string | null,"cargo_description"?: string | null,"client_id"?: string,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"direction"?: string,"eta"?: string | null,"etd"?: string | null,"gross_weight_kg"?: number | null,"id"?: string,"incoterm"?: string | null,"internal_notes"?: string | null,"load_type"?: string,"mode"?: string,"package_count"?: number | null,"port_of_discharge"?: string | null,"port_of_loading"?: string | null,"reference"?: string,"status"?: string,"updated_at"?: string,"vessel_name"?: string | null,"volume_cbm"?: number | null,"voyage_number"?: string | null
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
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "change_shipment_status":
{ Args: { "p_note"?: string,"p_shipment_id": string,"p_to_status": string }; Returns: undefined
                           },
"log_audit_event":
{ Args: { "p_action": string,"p_company_id": string,"p_entity_id"?: string,"p_entity_type"?: string,"p_metadata"?: Json }; Returns: undefined
                           },
"portal_list_shipments":
{ Args: Record<PropertyKey, never>; Returns: {
              "ata": string,"bill_of_lading_no": string,"cargo_description": string,"client_id": string,"container_count": number,"direction": string,"eta": string,"etd": string,"id": string,"load_type": string,"package_count": number,"port_of_discharge": string,"port_of_loading": string,"reference": string,"status": string,"updated_at": string,"vessel_name": string,"voyage_number": string
            }[]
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
