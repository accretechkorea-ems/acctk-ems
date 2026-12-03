export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      activity_types: {
        Row: {
          code: string
          created_at: string
          is_active: boolean
          is_remote: boolean
          is_system: boolean
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          is_active?: boolean
          is_remote?: boolean
          is_system?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          is_active?: boolean
          is_remote?: boolean
          is_system?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      admin_events: {
        Row: {
          action: string
          actor_engineer_id: number | null
          created_at: string
          detail: NonNullable<Json>
          id: number
          target_id: string | null
          target_type: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_engineer_id?: number | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          actor_engineer_id?: number | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_events_actor_engineer_id_fkey"
            columns: ["actor_engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      agency_map_20261118: {
        Row: {
          agency_customer_id: number | null
          agency_text: string
        }
        ComputedFields: never
        Insert: {
          agency_customer_id?: number | null
          agency_text: string
        }
        Update: {
          agency_customer_id?: number | null
          agency_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_map_20261118_agency_customer_id_fkey"
            columns: ["agency_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      approval_delegations: {
        Row: {
          created_at: string
          delegate_id: number
          delegation_id: number
          doc_type: string | null
          end_date: string
          owner_id: number
          reason: string | null
          start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delegate_id: number
          delegation_id?: never
          doc_type?: string | null
          end_date: string
          owner_id: number
          reason?: string | null
          start_date: string
        }
        Update: {
          created_at?: string
          delegate_id?: number
          delegation_id?: never
          doc_type?: string | null
          end_date?: string
          owner_id?: number
          reason?: string | null
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_delegations_delegate_id_fkey"
            columns: ["delegate_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "approval_delegations_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      approval_documents: {
        Row: {
          completed_at: string | null
          created_at: string
          current_step: number
          division: string
          doc_no: string
          doc_type: string
          document_id: number
          requester_id: number
          status: string
          submitted_at: string | null
          summary: NonNullable<Json>
          target_id: number | null
          target_table: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          current_step?: number
          division?: string
          doc_no: string
          doc_type: string
          document_id?: never
          requester_id: number
          status?: string
          submitted_at?: string | null
          summary?: NonNullable<Json>
          target_id?: number | null
          target_table: string
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          current_step?: number
          division?: string
          doc_no?: string
          doc_type?: string
          document_id?: never
          requester_id?: number
          status?: string
          submitted_at?: string | null
          summary?: NonNullable<Json>
          target_id?: number | null
          target_table?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_documents_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      approval_history: {
        Row: {
          action: string
          actor_id: number
          comment: string | null
          created_at: string
          document_id: number
          history_id: number
          step: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: number
          comment?: string | null
          created_at?: string
          document_id: number
          history_id?: never
          step?: number | null
        }
        Update: {
          action?: string
          actor_id?: number
          comment?: string | null
          created_at?: string
          document_id?: number
          history_id?: never
          step?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "approval_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "approval_history_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "approval_documents"
            referencedColumns: ["document_id"]
          },
        ]
      }
      approval_line_presets: {
        Row: {
          created_at: string
          doc_type: string | null
          lines: NonNullable<Json>
          name: string
          owner_id: number
          preset_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          doc_type?: string | null
          lines?: NonNullable<Json>
          name: string
          owner_id: number
          preset_id?: never
        }
        Update: {
          created_at?: string
          doc_type?: string | null
          lines?: NonNullable<Json>
          name?: string
          owner_id?: number
          preset_id?: never
        }
        Relationships: [
          {
            foreignKeyName: "approval_line_presets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      approval_lines: {
        Row: {
          acted_at: string | null
          acted_by: number | null
          approver_id: number
          comment: string | null
          document_id: number
          is_delegated_authority: boolean
          kind: string
          line_id: number
          state: string
          step: number | null
        }
        ComputedFields: never
        Insert: {
          acted_at?: string | null
          acted_by?: number | null
          approver_id: number
          comment?: string | null
          document_id: number
          is_delegated_authority?: boolean
          kind: string
          line_id?: never
          state?: string
          step?: number | null
        }
        Update: {
          acted_at?: string | null
          acted_by?: number | null
          approver_id?: number
          comment?: string | null
          document_id?: number
          is_delegated_authority?: boolean
          kind?: string
          line_id?: never
          state?: string
          step?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "approval_lines_acted_by_fkey"
            columns: ["acted_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "approval_lines_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "approval_lines_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "approval_documents"
            referencedColumns: ["document_id"]
          },
        ]
      }
      approval_requests: {
        Row: {
          approver_id: number | null
          comment: string | null
          created_at: string
          decided_at: string | null
          payload: NonNullable<Json>
          pdf_url: string | null
          reason: string | null
          request_id: number
          request_type: string
          requester_id: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approver_id?: number | null
          comment?: string | null
          created_at?: string
          decided_at?: string | null
          payload?: NonNullable<Json>
          pdf_url?: string | null
          reason?: string | null
          request_id?: never
          request_type: string
          requester_id: number
          status?: string
          updated_at?: string
        }
        Update: {
          approver_id?: number | null
          comment?: string | null
          created_at?: string
          decided_at?: string | null
          payload?: NonNullable<Json>
          pdf_url?: string | null
          reason?: string | null
          request_id?: never
          request_type?: string
          requester_id?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_requests_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "approval_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_email: string | null
          actor_uid: string | null
          id: number
          new_data: Json | null
          occurred_at: string
          old_data: Json | null
          row_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_uid?: string | null
          id?: never
          new_data?: Json | null
          occurred_at?: string
          old_data?: Json | null
          row_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_uid?: string | null
          id?: never
          new_data?: Json | null
          occurred_at?: string
          old_data?: Json | null
          row_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      bulk_uploads: {
        Row: {
          engineer_id: number | null
          fail_count: number | null
          file_name: string | null
          row_count: number | null
          success_count: number | null
          upload_id: number
          upload_type: string
          uploaded_at: string | null
        }
        ComputedFields: never
        Insert: {
          engineer_id?: number | null
          fail_count?: number | null
          file_name?: string | null
          row_count?: number | null
          success_count?: number | null
          upload_id?: number
          upload_type: string
          uploaded_at?: string | null
        }
        Update: {
          engineer_id?: number | null
          fail_count?: number | null
          file_name?: string | null
          row_count?: number | null
          success_count?: number | null
          upload_id?: number
          upload_type?: string
          uploaded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bulk_uploads_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      business_card_events: {
        Row: {
          actor_engineer_id: number | null
          card_id: number
          event_id: number
          event_type: string
          occurred_at: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_engineer_id?: number | null
          card_id: number
          event_id?: number
          event_type: string
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Update: {
          actor_engineer_id?: number | null
          card_id?: number
          event_id?: number
          event_type?: string
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "business_card_events_actor_engineer_id_fkey"
            columns: ["actor_engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "business_card_events_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "business_cards"
            referencedColumns: ["card_id"]
          },
        ]
      }
      business_cards: {
        Row: {
          address: string | null
          card_id: number
          company: string | null
          company_en: string | null
          created_at: string
          deleted_at: string | null
          department: string | null
          division: string
          email: string | null
          engineer_id: number | null
          fax: string | null
          import_batch_id: string | null
          import_page: number | null
          input_method: string
          memo: string | null
          mobile: string | null
          name: string
          name_en: string | null
          owner_engineer_id: number | null
          phone: string | null
          position: string | null
          registered_at: string
          registered_div: string | null
          registered_name: string | null
          registered_team: string | null
          status: string
          updated_at: string
          verified_at: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          card_id?: number
          company?: string | null
          company_en?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          division?: string
          email?: string | null
          engineer_id?: number | null
          fax?: string | null
          import_batch_id?: string | null
          import_page?: number | null
          input_method?: string
          memo?: string | null
          mobile?: string | null
          name: string
          name_en?: string | null
          owner_engineer_id?: number | null
          phone?: string | null
          position?: string | null
          registered_at?: string
          registered_div?: string | null
          registered_name?: string | null
          registered_team?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
          website?: string | null
        }
        Update: {
          address?: string | null
          card_id?: number
          company?: string | null
          company_en?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          division?: string
          email?: string | null
          engineer_id?: number | null
          fax?: string | null
          import_batch_id?: string | null
          import_page?: number | null
          input_method?: string
          memo?: string | null
          mobile?: string | null
          name?: string
          name_en?: string | null
          owner_engineer_id?: number | null
          phone?: string | null
          position?: string | null
          registered_at?: string
          registered_div?: string | null
          registered_name?: string | null
          registered_team?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "business_cards_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "business_cards_owner_engineer_id_fkey"
            columns: ["owner_engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      company_holidays: {
        Row: {
          created_at: string
          holiday_date: string
          is_manual: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          holiday_date: string
          is_manual?: boolean
          name: string
        }
        Update: {
          created_at?: string
          holiday_date?: string
          is_manual?: boolean
          name?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          contact_id: number
          customer_id: number
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: number | null
          department: string | null
          email: string | null
          fax: string | null
          memo: string | null
          mobile: string | null
          name: string | null
          name_en: string | null
          notes: string | null
          phone: string | null
          position: string | null
        }
        ComputedFields: never
        Insert: {
          contact_id?: number
          customer_id: number
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          department?: string | null
          email?: string | null
          fax?: string | null
          memo?: string | null
          mobile?: string | null
          name?: string | null
          name_en?: string | null
          notes?: string | null
          phone?: string | null
          position?: string | null
        }
        Update: {
          contact_id?: number
          customer_id?: number
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          department?: string | null
          email?: string | null
          fax?: string | null
          memo?: string | null
          mobile?: string | null
          name?: string | null
          name_en?: string | null
          notes?: string | null
          phone?: string | null
          position?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "fk_contacts_customer"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      customer_events: {
        Row: {
          actor_engineer_id: number | null
          created_at: string
          customer_id: number
          event_type: string
          id: number
          occurred_at: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_engineer_id?: number | null
          created_at?: string
          customer_id: number
          event_type: string
          id?: never
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Update: {
          actor_engineer_id?: number | null
          created_at?: string
          customer_id?: number
          event_type?: string
          id?: never
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "customer_events_actor_engineer_id_fkey"
            columns: ["actor_engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "customer_events_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          agency: string | null
          agency_customer_id: number | null
          category: string | null
          company_name: string | null
          created_at: string | null
          customer_id: number
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: number | null
          division: string | null
          industry: string | null
          is_agency: boolean
          is_parent: boolean
          latitude: number | null
          longitude: number | null
          name_en: string | null
          note: string | null
          parent_customer_id: number | null
          region1: string | null
          region2: string | null
          site_name: string | null
          status: string | null
          total_revenue: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          agency?: string | null
          agency_customer_id?: number | null
          category?: string | null
          company_name?: string | null
          created_at?: string | null
          customer_id?: number
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          division?: string | null
          industry?: string | null
          is_agency?: boolean
          is_parent?: boolean
          latitude?: number | null
          longitude?: number | null
          name_en?: string | null
          note?: string | null
          parent_customer_id?: number | null
          region1?: string | null
          region2?: string | null
          site_name?: string | null
          status?: string | null
          total_revenue?: number | null
        }
        Update: {
          address?: string | null
          agency?: string | null
          agency_customer_id?: number | null
          category?: string | null
          company_name?: string | null
          created_at?: string | null
          customer_id?: number
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          division?: string | null
          industry?: string | null
          is_agency?: boolean
          is_parent?: boolean
          latitude?: number | null
          longitude?: number | null
          name_en?: string | null
          note?: string | null
          parent_customer_id?: number | null
          region1?: string | null
          region2?: string | null
          site_name?: string | null
          status?: string | null
          total_revenue?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_agency_customer_id_fkey"
            columns: ["agency_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "customers_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "customers_parent_customer_id_fkey"
            columns: ["parent_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      customers_backup_20261118: {
        Row: {
          address: string | null
          agency: string | null
          category: string | null
          company_name: string | null
          created_at: string | null
          customer_id: number | null
          deleted_at: string | null
          division: string | null
          industry: string | null
          is_parent: boolean | null
          latitude: number | null
          longitude: number | null
          parent_customer_id: number | null
          region1: string | null
          region2: string | null
          site_name: string | null
          status: string | null
          total_revenue: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          agency?: string | null
          category?: string | null
          company_name?: string | null
          created_at?: string | null
          customer_id?: number | null
          deleted_at?: string | null
          division?: string | null
          industry?: string | null
          is_parent?: boolean | null
          latitude?: number | null
          longitude?: number | null
          parent_customer_id?: number | null
          region1?: string | null
          region2?: string | null
          site_name?: string | null
          status?: string | null
          total_revenue?: number | null
        }
        Update: {
          address?: string | null
          agency?: string | null
          category?: string | null
          company_name?: string | null
          created_at?: string | null
          customer_id?: number | null
          deleted_at?: string | null
          division?: string | null
          industry?: string | null
          is_parent?: boolean | null
          latitude?: number | null
          longitude?: number | null
          parent_customer_id?: number | null
          region1?: string | null
          region2?: string | null
          site_name?: string | null
          status?: string | null
          total_revenue?: number | null
        }
        Relationships: []
      }
      customers_region_backup_20261119: {
        Row: {
          address: string | null
          customer_id: number | null
          region1: string | null
          region2: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          customer_id?: number | null
          region1?: string | null
          region2?: string | null
        }
        Update: {
          address?: string | null
          customer_id?: number | null
          region1?: string | null
          region2?: string | null
        }
        Relationships: []
      }
      devices: {
        Row: {
          category: string | null
          created_by: number | null
          customer_id: number
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: number | null
          device_id: number
          device_name: string | null
          device_name2: string | null
          disposed_at: string | null
          image_url: string | null
          install_at: string | null
          install_date: string | null
          install_day_known: boolean | null
          install_due_month: string | null
          install_engineer: string | null
          install_year: string | null
          master_pending: boolean
          next_calibration_date: string | null
          option: string | null
          packing_list_url: string | null
          program: string | null
          serial_number: string | null
          source_quote_id: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_by?: number | null
          customer_id: number
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          device_id?: number
          device_name?: string | null
          device_name2?: string | null
          disposed_at?: string | null
          image_url?: string | null
          install_at?: string | null
          install_date?: string | null
          install_day_known?: boolean | null
          install_due_month?: string | null
          install_engineer?: string | null
          install_year?: string | null
          master_pending?: boolean
          next_calibration_date?: string | null
          option?: string | null
          packing_list_url?: string | null
          program?: string | null
          serial_number?: string | null
          source_quote_id?: number | null
          status?: string
        }
        Update: {
          category?: string | null
          created_by?: number | null
          customer_id?: number
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          device_id?: number
          device_name?: string | null
          device_name2?: string | null
          disposed_at?: string | null
          image_url?: string | null
          install_at?: string | null
          install_date?: string | null
          install_day_known?: boolean | null
          install_due_month?: string | null
          install_engineer?: string | null
          install_year?: string | null
          master_pending?: boolean
          next_calibration_date?: string | null
          option?: string | null
          packing_list_url?: string | null
          program?: string | null
          serial_number?: string | null
          source_quote_id?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "devices_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "devices_source_quote_id_fkey"
            columns: ["source_quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["quote_id"]
          },
          {
            foreignKeyName: "fk_devices_customer"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      devices_backup_20260914: {
        Row: {
          category: string | null
          customer_id: number | null
          deleted_at: string | null
          device_id: number | null
          device_name: string | null
          device_name2: string | null
          image_url: string | null
          install_date: string | null
          install_engineer: string | null
          install_year: string | null
          option: string | null
          packing_list_url: string | null
          program: string | null
          serial_number: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          customer_id?: number | null
          deleted_at?: string | null
          device_id?: number | null
          device_name?: string | null
          device_name2?: string | null
          image_url?: string | null
          install_date?: string | null
          install_engineer?: string | null
          install_year?: string | null
          option?: string | null
          packing_list_url?: string | null
          program?: string | null
          serial_number?: string | null
        }
        Update: {
          category?: string | null
          customer_id?: number | null
          deleted_at?: string | null
          device_id?: number | null
          device_name?: string | null
          device_name2?: string | null
          image_url?: string | null
          install_date?: string | null
          install_engineer?: string | null
          install_year?: string | null
          option?: string | null
          packing_list_url?: string | null
          program?: string | null
          serial_number?: string | null
        }
        Relationships: []
      }
      documents: {
        Row: {
          category: string
          created_at: string | null
          description: string | null
          doc_id: number
          engineer_id: number | null
          file_type: string | null
          file_url: string
          title: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string | null
          description?: string | null
          doc_id?: number
          engineer_id?: number | null
          file_type?: string | null
          file_url: string
          title: string
        }
        Update: {
          category?: string
          created_at?: string | null
          description?: string | null
          doc_id?: number
          engineer_id?: number | null
          file_type?: string | null
          file_url?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      download_logs: {
        Row: {
          action: string | null
          company_name: string | null
          downloaded_at: string | null
          engineer_id: number | null
          log_id: number
          quote_id: number | null
          quote_number: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          company_name?: string | null
          downloaded_at?: string | null
          engineer_id?: number | null
          log_id?: never
          quote_id?: number | null
          quote_number?: string | null
        }
        Update: {
          action?: string | null
          company_name?: string | null
          downloaded_at?: string | null
          engineer_id?: number | null
          log_id?: never
          quote_id?: number | null
          quote_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "download_logs_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "download_logs_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["quote_id"]
          },
        ]
      }
      engineers: {
        Row: {
          allowed_categories: string[] | null
          can_switch_division: boolean
          email: string | null
          engineer_id: number
          home_address: string | null
          home_lat: number | null
          home_lng: number | null
          in_sales_stats: boolean | null
          initials: string | null
          left_at: string | null
          must_change_password: boolean
          name: string
          office: string | null
          permission_level: string
          position: string | null
          profile_image_url: string | null
          resigned_date: string | null
          role: string
          team_id: number | null
          teams: string | null
          tel: string | null
        }
        ComputedFields: never
        Insert: {
          allowed_categories?: string[] | null
          can_switch_division?: boolean
          email?: string | null
          engineer_id?: number
          home_address?: string | null
          home_lat?: number | null
          home_lng?: number | null
          in_sales_stats?: boolean | null
          initials?: string | null
          left_at?: string | null
          must_change_password?: boolean
          name: string
          office?: string | null
          permission_level?: string
          position?: string | null
          profile_image_url?: string | null
          resigned_date?: string | null
          role?: string
          team_id?: number | null
          teams?: string | null
          tel?: string | null
        }
        Update: {
          allowed_categories?: string[] | null
          can_switch_division?: boolean
          email?: string | null
          engineer_id?: number
          home_address?: string | null
          home_lat?: number | null
          home_lng?: number | null
          in_sales_stats?: boolean | null
          initials?: string | null
          left_at?: string | null
          must_change_password?: boolean
          name?: string
          office?: string | null
          permission_level?: string
          position?: string | null
          profile_image_url?: string | null
          resigned_date?: string | null
          role?: string
          team_id?: number | null
          teams?: string | null
          tel?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "engineers_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_configs: {
        Row: {
          active: boolean
          created_at: string
          id: number
          model_id: number
          name: string
          pending: boolean
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: number
          model_id: number
          name: string
          pending?: boolean
          sort?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: number
          model_id?: number
          name?: string
          pending?: boolean
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "equipment_configs_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "equipment_models"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_lineups: {
        Row: {
          active: boolean
          brand: string | null
          created_at: string
          id: number
          line: string
          name: string
          pending: boolean
          series: string | null
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          brand?: string | null
          created_at?: string
          id?: number
          line?: string
          name: string
          pending?: boolean
          series?: string | null
          sort?: number
        }
        Update: {
          active?: boolean
          brand?: string | null
          created_at?: string
          id?: number
          line?: string
          name?: string
          pending?: boolean
          series?: string | null
          sort?: number
        }
        Relationships: []
      }
      equipment_models: {
        Row: {
          active: boolean
          created_at: string
          id: number
          lineup_id: number
          name: string
          pending: boolean
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: number
          lineup_id: number
          name: string
          pending?: boolean
          sort?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: number
          lineup_id?: number
          name?: string
          pending?: boolean
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "equipment_models_lineup_id_fkey"
            columns: ["lineup_id"]
            isOneToOne: false
            referencedRelation: "equipment_lineups"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rate: {
        Row: {
          currency: string
          id: number
          rate: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          currency?: string
          id?: number
          rate?: number | null
          updated_at?: string | null
        }
        Update: {
          currency?: string
          id?: number
          rate?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      expense_presets: {
        Row: {
          display_order: number | null
          is_active: boolean | null
          item_name: string
          preset_id: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          display_order?: number | null
          is_active?: boolean | null
          item_name: string
          preset_id?: number
          unit_price: number
        }
        Update: {
          display_order?: number | null
          is_active?: boolean | null
          item_name?: string
          preset_id?: number
          unit_price?: number
        }
        Relationships: []
      }
      holding_notes: {
        Row: {
          content: string
          created_at: string
          engineer_id: number
          holding_id: number
          note_id: number
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          engineer_id: number
          holding_id: number
          note_id?: number
        }
        Update: {
          content?: string
          created_at?: string
          engineer_id?: number
          holding_id?: number
          note_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "holding_notes_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "holding_notes_holding_id_fkey"
            columns: ["holding_id"]
            isOneToOne: false
            referencedRelation: "holdings"
            referencedColumns: ["holding_id"]
          },
        ]
      }
      holdings: {
        Row: {
          created_at: string
          created_by: number
          customer_id: number
          device_id: number
          holding_id: number
          resolved_at: string | null
          resolved_note: string | null
          service_id: number | null
          started_at: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: number
          customer_id: number
          device_id: number
          holding_id?: number
          resolved_at?: string | null
          resolved_note?: string | null
          service_id?: number | null
          started_at?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: number
          customer_id?: number
          device_id?: number
          holding_id?: number
          resolved_at?: string | null
          resolved_note?: string | null
          service_id?: number | null
          started_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "holdings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "holdings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "holdings_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["device_id"]
          },
          {
            foreignKeyName: "holdings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "service_history"
            referencedColumns: ["service_id"]
          },
        ]
      }
      inquiries: {
        Row: {
          cancelled_at: string | null
          created_at: string
          created_by: number | null
          customer_id: number | null
          device_id: number | null
          equipment_series: string | null
          id: string
          inquiry_no: string
          inquiry_type: string
          is_backfill: boolean
          issued_date: string
          period_key: string
          seq: number
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          created_by?: number | null
          customer_id?: number | null
          device_id?: number | null
          equipment_series?: string | null
          id?: string
          inquiry_no: string
          inquiry_type: string
          is_backfill?: boolean
          issued_date: string
          period_key: string
          seq: number
          status?: string
          title?: string
          updated_at?: string
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          created_by?: number | null
          customer_id?: number | null
          device_id?: number | null
          equipment_series?: string | null
          id?: string
          inquiry_no?: string
          inquiry_type?: string
          is_backfill?: boolean
          issued_date?: string
          period_key?: string
          seq?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inquiries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "inquiries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "inquiries_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["device_id"]
          },
        ]
      }
      inquiry_attachments: {
        Row: {
          byte_size: number | null
          content_type: string | null
          created_at: string
          file_name: string
          file_path: string
          id: number
          inquiry_id: string
          message_id: number
          sort_order: number
          uploaded_by: number | null
        }
        ComputedFields: never
        Insert: {
          byte_size?: number | null
          content_type?: string | null
          created_at?: string
          file_name: string
          file_path: string
          id?: never
          inquiry_id: string
          message_id: number
          sort_order?: number
          uploaded_by?: number | null
        }
        Update: {
          byte_size?: number | null
          content_type?: string | null
          created_at?: string
          file_name?: string
          file_path?: string
          id?: never
          inquiry_id?: string
          message_id?: number
          sort_order?: number
          uploaded_by?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_attachments_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiry_attachments_message_fkey"
            columns: ["message_id", "inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_messages"
            referencedColumns: ["id", "inquiry_id"]
          },
          {
            foreignKeyName: "inquiry_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      inquiry_messages: {
        Row: {
          body: string
          created_at: string
          created_by: number | null
          direction: string | null
          entry_date: string
          id: number
          inquiry_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: number | null
          direction?: string | null
          entry_date: string
          id?: never
          inquiry_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: number | null
          direction?: string | null
          entry_date?: string
          id?: never
          inquiry_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_messages_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "inquiry_messages_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
        ]
      }
      inquiry_sequence: {
        Row: {
          period_key: string
          seq: number
          type_code: string
        }
        ComputedFields: never
        Insert: {
          period_key: string
          seq?: number
          type_code: string
        }
        Update: {
          period_key?: string
          seq?: number
          type_code?: string
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          created_at: string | null
          item_id: number
          item_name: string
          item_no: string | null
          location: string | null
          lot_no: string | null
          part_code: string | null
          po_no: string | null
          quantity: number
          received_date: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          item_id?: number
          item_name: string
          item_no?: string | null
          location?: string | null
          lot_no?: string | null
          part_code?: string | null
          po_no?: string | null
          quantity?: number
          received_date?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          item_id?: number
          item_name?: string
          item_no?: string | null
          location?: string | null
          lot_no?: string | null
          part_code?: string | null
          po_no?: string | null
          quantity?: number
          received_date?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      inventory_logs: {
        Row: {
          bulk_upload_id: number | null
          engineer_id: number | null
          is_restocked: boolean | null
          item_id: number | null
          log_id: number
          log_type: string
          logged_at: string | null
          note: string | null
          outlet_company: string | null
          quantity_out: number
          reason: string | null
          requester_id: number | null
        }
        ComputedFields: never
        Insert: {
          bulk_upload_id?: number | null
          engineer_id?: number | null
          is_restocked?: boolean | null
          item_id?: number | null
          log_id?: number
          log_type?: string
          logged_at?: string | null
          note?: string | null
          outlet_company?: string | null
          quantity_out: number
          reason?: string | null
          requester_id?: number | null
        }
        Update: {
          bulk_upload_id?: number | null
          engineer_id?: number | null
          is_restocked?: boolean | null
          item_id?: number | null
          log_id?: number
          log_type?: string
          logged_at?: string | null
          note?: string | null
          outlet_company?: string | null
          quantity_out?: number
          reason?: string | null
          requester_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_logs_bulk_upload_id_fkey"
            columns: ["bulk_upload_id"]
            isOneToOne: false
            referencedRelation: "bulk_uploads"
            referencedColumns: ["upload_id"]
          },
          {
            foreignKeyName: "inventory_logs_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "inventory_logs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "inventory_logs_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      inventory_requests: {
        Row: {
          approver_id: number | null
          item_id: number | null
          note: string | null
          outlet_company: string | null
          processed_at: string | null
          processed_by: number | null
          quantity: number | null
          reason: string | null
          reject_reason: string | null
          request_id: number
          requested_at: string | null
          requester_id: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          approver_id?: number | null
          item_id?: number | null
          note?: string | null
          outlet_company?: string | null
          processed_at?: string | null
          processed_by?: number | null
          quantity?: number | null
          reason?: string | null
          reject_reason?: string | null
          request_id?: number
          requested_at?: string | null
          requester_id?: number | null
          status?: string | null
        }
        Update: {
          approver_id?: number | null
          item_id?: number | null
          note?: string | null
          outlet_company?: string | null
          processed_at?: string | null
          processed_by?: number | null
          quantity?: number | null
          reason?: string | null
          reject_reason?: string | null
          request_id?: number
          requested_at?: string | null
          requester_id?: number | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_requests_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "inventory_requests_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "inventory_requests_processed_by_fkey"
            columns: ["processed_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "inventory_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      leads: {
        Row: {
          address: string | null
          admin_memo: string | null
          assigned_by: number | null
          assigned_to: number | null
          block_reason: string | null
          blocked_at: string | null
          blocked_by: number | null
          budget_status: string
          business_card_url: string | null
          city: string
          competitor: string[] | null
          competitor_other: string | null
          contact_dept: string | null
          contact_email: string
          contact_first_name: string | null
          contact_last_name: string | null
          contact_mobile: string
          contact_name: string | null
          contact_office_tel: string | null
          contact_title: string | null
          converted_opportunity_id: number | null
          country: string
          created_at: string
          customer_company: string
          customer_id: number | null
          expected_purchase: string | null
          industry: string
          interest_product: string
          lead_id: number
          lead_no: string | null
          meeting_note: string
          partner_company: string
          partner_contact: string | null
          partner_email: string | null
          partner_name: string
          products: string
          purchase_period: string | null
          recall_reason: string | null
          recalled_at: string | null
          recalled_by: number | null
          recalled_no: string | null
          request_note: string | null
          skip_reason: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          admin_memo?: string | null
          assigned_by?: number | null
          assigned_to?: number | null
          block_reason?: string | null
          blocked_at?: string | null
          blocked_by?: number | null
          budget_status: string
          business_card_url?: string | null
          city: string
          competitor?: string[] | null
          competitor_other?: string | null
          contact_dept?: string | null
          contact_email: string
          contact_first_name?: string | null
          contact_last_name?: string | null
          contact_mobile: string
          contact_name?: string | null
          contact_office_tel?: string | null
          contact_title?: string | null
          converted_opportunity_id?: number | null
          country?: string
          created_at?: string
          customer_company: string
          customer_id?: number | null
          expected_purchase?: string | null
          industry: string
          interest_product: string
          lead_id?: number
          lead_no?: string | null
          meeting_note: string
          partner_company: string
          partner_contact?: string | null
          partner_email?: string | null
          partner_name: string
          products: string
          purchase_period?: string | null
          recall_reason?: string | null
          recalled_at?: string | null
          recalled_by?: number | null
          recalled_no?: string | null
          request_note?: string | null
          skip_reason?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          admin_memo?: string | null
          assigned_by?: number | null
          assigned_to?: number | null
          block_reason?: string | null
          blocked_at?: string | null
          blocked_by?: number | null
          budget_status?: string
          business_card_url?: string | null
          city?: string
          competitor?: string[] | null
          competitor_other?: string | null
          contact_dept?: string | null
          contact_email?: string
          contact_first_name?: string | null
          contact_last_name?: string | null
          contact_mobile?: string
          contact_name?: string | null
          contact_office_tel?: string | null
          contact_title?: string | null
          converted_opportunity_id?: number | null
          country?: string
          created_at?: string
          customer_company?: string
          customer_id?: number | null
          expected_purchase?: string | null
          industry?: string
          interest_product?: string
          lead_id?: number
          lead_no?: string | null
          meeting_note?: string
          partner_company?: string
          partner_contact?: string | null
          partner_email?: string | null
          partner_name?: string
          products?: string
          purchase_period?: string | null
          recall_reason?: string | null
          recalled_at?: string | null
          recalled_by?: number | null
          recalled_no?: string | null
          request_note?: string | null
          skip_reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "leads_blocked_by_fkey"
            columns: ["blocked_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "leads_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "leads_recalled_by_fkey"
            columns: ["recalled_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      lost_reasons: {
        Row: {
          active: boolean
          created_at: string
          label: string
          reason_id: number
          requires_competitor: boolean
          requires_note: boolean
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          label: string
          reason_id?: number
          requires_competitor?: boolean
          requires_note?: boolean
          sort?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          label?: string
          reason_id?: number
          requires_competitor?: boolean
          requires_note?: boolean
          sort?: number
        }
        Relationships: []
      }
      notices: {
        Row: {
          body: string | null
          created_at: string
          created_by: number | null
          ends_at: string
          image_urls: string[]
          notice_id: number
          starts_at: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          created_by?: number | null
          ends_at: string
          image_urls?: string[]
          notice_id?: number
          starts_at: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          created_at?: string
          created_by?: number | null
          ends_at?: string
          image_urls?: string[]
          notice_id?: number
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string | null
          engineer_id: number | null
          id: number
          is_read: boolean | null
          link: string | null
          message: string | null
          title: string | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          engineer_id?: number | null
          id?: number
          is_read?: boolean | null
          link?: string | null
          message?: string | null
          title?: string | null
          type?: string | null
        }
        Update: {
          created_at?: string | null
          engineer_id?: number | null
          id?: number
          is_read?: boolean | null
          link?: string | null
          message?: string | null
          title?: string | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      offices: {
        Row: {
          address: string
          code: string
          created_at: string
          is_active: boolean
          label: string
          latitude: number | null
          longitude: number | null
          office_id: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          code: string
          created_at?: string
          is_active?: boolean
          label: string
          latitude?: number | null
          longitude?: number | null
          office_id?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          address?: string
          code?: string
          created_at?: string
          is_active?: boolean
          label?: string
          latitude?: number | null
          longitude?: number | null
          office_id?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      opportunity_contacts: {
        Row: {
          contact_id: number
          created_at: string
          opportunity_id: number
        }
        ComputedFields: never
        Insert: {
          contact_id: number
          created_at?: string
          opportunity_id: number
        }
        Update: {
          contact_id?: number
          created_at?: string
          opportunity_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "opportunity_contacts_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "sales_opportunities"
            referencedColumns: ["opportunity_id"]
          },
        ]
      }
      opportunity_stage_history: {
        Row: {
          changed_at: string
          changed_by: number | null
          from_stage: string | null
          id: number
          opportunity_id: number
          to_stage: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: number | null
          from_stage?: string | null
          id?: number
          opportunity_id: number
          to_stage: string
        }
        Update: {
          changed_at?: string
          changed_by?: number | null
          from_stage?: string | null
          id?: number
          opportunity_id?: number
          to_stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_stage_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "opportunity_stage_history_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "sales_opportunities"
            referencedColumns: ["opportunity_id"]
          },
        ]
      }
      policy_backup_20261202: {
        Row: {
          cmd: string
          id: number
          policyname: string
          qual: string | null
          roles: string
          tablename: string
          taken_at: string
        }
        ComputedFields: never
        Insert: {
          cmd: string
          id?: number
          policyname: string
          qual?: string | null
          roles: string
          tablename: string
          taken_at?: string
        }
        Update: {
          cmd?: string
          id?: number
          policyname?: string
          qual?: string | null
          roles?: string
          tablename?: string
          taken_at?: string
        }
        Relationships: []
      }
      price_list: {
        Row: {
          cost_jpy: number | null
          currency: string
          delivery_time: string | null
          grp: string | null
          id: number
          item_code: string | null
          item_name_en: string | null
          item_name_jp: string | null
          line: string | null
          model_en: string | null
          model_jp: string | null
          note1_en: string | null
          note1_jp: string | null
          note2_en: string | null
          note2_jp: string | null
          note3_en: string | null
          note3_jp: string | null
          note4_jp: string | null
          note5_jp: string | null
          plnt: string | null
          price_jpy: number | null
          sheet_name: string | null
          stock_quantity: number | null
          updated_at: string | null
          variant: string
        }
        ComputedFields: never
        Insert: {
          cost_jpy?: number | null
          currency?: string
          delivery_time?: string | null
          grp?: string | null
          id?: number
          item_code?: string | null
          item_name_en?: string | null
          item_name_jp?: string | null
          line?: string | null
          model_en?: string | null
          model_jp?: string | null
          note1_en?: string | null
          note1_jp?: string | null
          note2_en?: string | null
          note2_jp?: string | null
          note3_en?: string | null
          note3_jp?: string | null
          note4_jp?: string | null
          note5_jp?: string | null
          plnt?: string | null
          price_jpy?: number | null
          sheet_name?: string | null
          stock_quantity?: number | null
          updated_at?: string | null
          variant?: string
        }
        Update: {
          cost_jpy?: number | null
          currency?: string
          delivery_time?: string | null
          grp?: string | null
          id?: number
          item_code?: string | null
          item_name_en?: string | null
          item_name_jp?: string | null
          line?: string | null
          model_en?: string | null
          model_jp?: string | null
          note1_en?: string | null
          note1_jp?: string | null
          note2_en?: string | null
          note2_jp?: string | null
          note3_en?: string | null
          note3_jp?: string | null
          note4_jp?: string | null
          note5_jp?: string | null
          plnt?: string | null
          price_jpy?: number | null
          sheet_name?: string | null
          stock_quantity?: number | null
          updated_at?: string | null
          variant?: string
        }
        Relationships: []
      }
      price_list_imports: {
        Row: {
          applied_at: string
          applied_by: number | null
          file_name: string
          import_id: number
          inserted_count: number
          note: string | null
          sheet_name: string
          skipped_count: number
          unchanged_count: number
          updated_count: number
          valid_text: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          applied_by?: number | null
          file_name: string
          import_id?: never
          inserted_count?: number
          note?: string | null
          sheet_name: string
          skipped_count?: number
          unchanged_count?: number
          updated_count?: number
          valid_text?: string | null
        }
        Update: {
          applied_at?: string
          applied_by?: number | null
          file_name?: string
          import_id?: never
          inserted_count?: number
          note?: string | null
          sheet_name?: string
          skipped_count?: number
          unchanged_count?: number
          updated_count?: number
          valid_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_list_imports_applied_by_fkey"
            columns: ["applied_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      quote_categories: {
        Row: {
          code: string
          created_at: string
          is_active: boolean
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          is_active?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          is_active?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      quote_expenses: {
        Row: {
          amount: number
          created_at: string | null
          days: number | null
          expense_id: number
          headcount: number | null
          item_name: string
          quote_id: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          days?: number | null
          expense_id?: number
          headcount?: number | null
          item_name: string
          quote_id: number
          unit_price: number
        }
        Update: {
          amount?: number
          created_at?: string | null
          days?: number | null
          expense_id?: number
          headcount?: number | null
          item_name?: string
          quote_id?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_expenses_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["quote_id"]
          },
        ]
      }
      quote_items: {
        Row: {
          category: string | null
          cost_amount: number | null
          currency: string
          exchange_rate: number | null
          group_kind: string | null
          item_id: number
          model_name: string | null
          part_code: string | null
          price_list_id: number | null
          product_name: string | null
          profit_amount: number | null
          profit_rate: number | null
          quantity: number | null
          quote_id: number | null
          row_kind: string | null
          sub_lines: Json | null
          supply_amount: number | null
          tariff_rate: number | null
          tax_amount: number | null
          unit_price_jpy: number | null
          unit_price_krw: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          cost_amount?: number | null
          currency?: string
          exchange_rate?: number | null
          group_kind?: string | null
          item_id?: never
          model_name?: string | null
          part_code?: string | null
          price_list_id?: number | null
          product_name?: string | null
          profit_amount?: number | null
          profit_rate?: number | null
          quantity?: number | null
          quote_id?: number | null
          row_kind?: string | null
          sub_lines?: Json | null
          supply_amount?: number | null
          tariff_rate?: number | null
          tax_amount?: number | null
          unit_price_jpy?: number | null
          unit_price_krw?: number | null
        }
        Update: {
          category?: string | null
          cost_amount?: number | null
          currency?: string
          exchange_rate?: number | null
          group_kind?: string | null
          item_id?: never
          model_name?: string | null
          part_code?: string | null
          price_list_id?: number | null
          product_name?: string | null
          profit_amount?: number | null
          profit_rate?: number | null
          quantity?: number | null
          quote_id?: number | null
          row_kind?: string | null
          sub_lines?: Json | null
          supply_amount?: number | null
          tariff_rate?: number | null
          tax_amount?: number | null
          unit_price_jpy?: number | null
          unit_price_krw?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_items_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "quote_categories"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "quote_items_price_list_id_fkey"
            columns: ["price_list_id"]
            isOneToOne: false
            referencedRelation: "price_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["quote_id"]
          },
        ]
      }
      quote_repair_info: {
        Row: {
          cause: string | null
          created_at: string
          created_by: number | null
          quote_id: number
          result: string | null
          symptom: string | null
          updated_at: string
          updated_by: number | null
        }
        ComputedFields: never
        Insert: {
          cause?: string | null
          created_at?: string
          created_by?: number | null
          quote_id: number
          result?: string | null
          symptom?: string | null
          updated_at?: string
          updated_by?: number | null
        }
        Update: {
          cause?: string | null
          created_at?: string
          created_by?: number | null
          quote_id?: number
          result?: string | null
          symptom?: string | null
          updated_at?: string
          updated_by?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_repair_info_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "quote_repair_info_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: true
            referencedRelation: "quotes"
            referencedColumns: ["quote_id"]
          },
          {
            foreignKeyName: "quote_repair_info_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      quote_repair_photos: {
        Row: {
          caption: string | null
          created_at: string
          photo_id: number
          quote_id: number
          sort_order: number
          storage_path: string
          uploaded_by: number | null
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          photo_id?: never
          quote_id: number
          sort_order?: number
          storage_path: string
          uploaded_by?: number | null
        }
        Update: {
          caption?: string | null
          created_at?: string
          photo_id?: never
          quote_id?: number
          sort_order?: number
          storage_path?: string
          uploaded_by?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_repair_photos_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["quote_id"]
          },
          {
            foreignKeyName: "quote_repair_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      quote_sequence: {
        Row: {
          date_str: string | null
          engineer_id: number | null
          id: number
          seq: number | null
        }
        ComputedFields: never
        Insert: {
          date_str?: string | null
          engineer_id?: number | null
          id?: number
          seq?: number | null
        }
        Update: {
          date_str?: string | null
          engineer_id?: number | null
          id?: number
          seq?: number | null
        }
        Relationships: []
      }
      quote_template_items: {
        Row: {
          default_checked: boolean
          default_cost_jpy: number | null
          default_sell_price: number | null
          group_kind: string
          id: string
          item_name: string | null
          part_code: string | null
          qty_per_unit: number
          row_kind: string
          sort_order: number
          template_id: string
          variant: string
        }
        ComputedFields: never
        Insert: {
          default_checked?: boolean
          default_cost_jpy?: number | null
          default_sell_price?: number | null
          group_kind: string
          id?: string
          item_name?: string | null
          part_code?: string | null
          qty_per_unit?: number
          row_kind?: string
          sort_order?: number
          template_id: string
          variant?: string
        }
        Update: {
          default_checked?: boolean
          default_cost_jpy?: number | null
          default_sell_price?: number | null
          group_kind?: string
          id?: string
          item_name?: string | null
          part_code?: string | null
          qty_per_unit?: number
          row_kind?: string
          sort_order?: number
          template_id?: string
          variant?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_template_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "quote_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_templates: {
        Row: {
          category: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: number | null
          form_kind: string
          id: string
          is_deleted: boolean
          last_used_at: string | null
          model_key: string | null
          name: string
          owner_id: number | null
          owner_name: string
          updated_at: string
          updated_by: number | null
          used_count: number
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: number | null
          form_kind?: string
          id?: string
          is_deleted?: boolean
          last_used_at?: string | null
          model_key?: string | null
          name: string
          owner_id?: number | null
          owner_name: string
          updated_at?: string
          updated_by?: number | null
          used_count?: number
        }
        Update: {
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: number | null
          form_kind?: string
          id?: string
          is_deleted?: boolean
          last_used_at?: string | null
          model_key?: string | null
          name?: string
          owner_id?: number | null
          owner_name?: string
          updated_at?: string
          updated_by?: number | null
          used_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_templates_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "quote_categories"
            referencedColumns: ["code"]
          },
        ]
      }
      quote_user_defaults: {
        Row: {
          category: string
          engineer_email: string
          exchange_rate: number | null
          margin_rate: number | null
          tariff_rate: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          engineer_email: string
          exchange_rate?: number | null
          margin_rate?: number | null
          tariff_rate?: number | null
          updated_at?: string
        }
        Update: {
          category?: string
          engineer_email?: string
          exchange_rate?: number | null
          margin_rate?: number | null
          tariff_rate?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      quotes: {
        Row: {
          backfilled_at: string | null
          backfilled_by: number | null
          category: string | null
          competitor: string | null
          created_at: string | null
          created_by: number
          customer_id: number | null
          dealer_id: number | null
          dealer_stock: boolean
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: number | null
          delivery_info: string | null
          delivery_method: string | null
          engineer_id: number | null
          fail_reason: string | null
          form_kind: string | null
          lost_at: string | null
          lost_reason_id: number | null
          note: string | null
          opportunity_id: number | null
          order_completed_at: string | null
          order_completed_by: string | null
          order_date: string | null
          order_memo: string | null
          order_request_memo: string | null
          pdf_url: string | null
          profit_rate: number | null
          purchase_order_at: string | null
          purchase_order_url: string | null
          quote_date: string
          quote_id: number
          quote_number: string
          quote_type: string | null
          recipient: string | null
          recipient_contact_id: number | null
          revenue_date: string | null
          revive_reason: string | null
          revived_at: string | null
          revived_by: number | null
          shipping_date: string | null
          status: string | null
          subject: string | null
          tax_completed_by: string | null
          tax_invoice_completed_at: string | null
          tax_invoice_date: string | null
          tax_invoice_requested_at: string | null
          terms: Json | null
          total_amount: number | null
          total_cost: number | null
          total_profit: number | null
          total_supply: number | null
          total_tax: number | null
        }
        ComputedFields: never
        Insert: {
          backfilled_at?: string | null
          backfilled_by?: number | null
          category?: string | null
          competitor?: string | null
          created_at?: string | null
          created_by: number
          customer_id?: number | null
          dealer_id?: number | null
          dealer_stock?: boolean
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          delivery_info?: string | null
          delivery_method?: string | null
          engineer_id?: number | null
          fail_reason?: string | null
          form_kind?: string | null
          lost_at?: string | null
          lost_reason_id?: number | null
          note?: string | null
          opportunity_id?: number | null
          order_completed_at?: string | null
          order_completed_by?: string | null
          order_date?: string | null
          order_memo?: string | null
          order_request_memo?: string | null
          pdf_url?: string | null
          profit_rate?: number | null
          purchase_order_at?: string | null
          purchase_order_url?: string | null
          quote_date: string
          quote_id?: never
          quote_number: string
          quote_type?: string | null
          recipient?: string | null
          recipient_contact_id?: number | null
          revenue_date?: string | null
          revive_reason?: string | null
          revived_at?: string | null
          revived_by?: number | null
          shipping_date?: string | null
          status?: string | null
          subject?: string | null
          tax_completed_by?: string | null
          tax_invoice_completed_at?: string | null
          tax_invoice_date?: string | null
          tax_invoice_requested_at?: string | null
          terms?: Json | null
          total_amount?: number | null
          total_cost?: number | null
          total_profit?: number | null
          total_supply?: number | null
          total_tax?: number | null
        }
        Update: {
          backfilled_at?: string | null
          backfilled_by?: number | null
          category?: string | null
          competitor?: string | null
          created_at?: string | null
          created_by?: number
          customer_id?: number | null
          dealer_id?: number | null
          dealer_stock?: boolean
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: number | null
          delivery_info?: string | null
          delivery_method?: string | null
          engineer_id?: number | null
          fail_reason?: string | null
          form_kind?: string | null
          lost_at?: string | null
          lost_reason_id?: number | null
          note?: string | null
          opportunity_id?: number | null
          order_completed_at?: string | null
          order_completed_by?: string | null
          order_date?: string | null
          order_memo?: string | null
          order_request_memo?: string | null
          pdf_url?: string | null
          profit_rate?: number | null
          purchase_order_at?: string | null
          purchase_order_url?: string | null
          quote_date?: string
          quote_id?: never
          quote_number?: string
          quote_type?: string | null
          recipient?: string | null
          recipient_contact_id?: number | null
          revenue_date?: string | null
          revive_reason?: string | null
          revived_at?: string | null
          revived_by?: number | null
          shipping_date?: string | null
          status?: string | null
          subject?: string | null
          tax_completed_by?: string | null
          tax_invoice_completed_at?: string | null
          tax_invoice_date?: string | null
          tax_invoice_requested_at?: string | null
          terms?: Json | null
          total_amount?: number | null
          total_cost?: number | null
          total_profit?: number | null
          total_supply?: number | null
          total_tax?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quotes_backfilled_by_fkey"
            columns: ["backfilled_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "quotes_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "quote_categories"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "quotes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "quotes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "quotes_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "quotes_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "quotes_lost_reason_id_fkey"
            columns: ["lost_reason_id"]
            isOneToOne: false
            referencedRelation: "lost_reasons"
            referencedColumns: ["reason_id"]
          },
          {
            foreignKeyName: "quotes_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "sales_opportunities"
            referencedColumns: ["opportunity_id"]
          },
          {
            foreignKeyName: "quotes_recipient_contact_id_fkey"
            columns: ["recipient_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "quotes_revived_by_fkey"
            columns: ["revived_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      quotes_backup_20261118: {
        Row: {
          category: string | null
          created_at: string | null
          created_by: number | null
          customer_id: number | null
          dealer_id: number | null
          delete_reason: string | null
          delivery_info: string | null
          delivery_method: string | null
          engineer_id: number | null
          fail_reason: string | null
          form_kind: string | null
          note: string | null
          opportunity_id: number | null
          order_completed_at: string | null
          order_completed_by: string | null
          order_date: string | null
          order_memo: string | null
          order_request_memo: string | null
          pdf_url: string | null
          profit_rate: number | null
          purchase_order_at: string | null
          purchase_order_url: string | null
          quote_date: string | null
          quote_id: number | null
          quote_number: string | null
          quote_type: string | null
          recipient: string | null
          recipient_contact_id: number | null
          revenue_date: string | null
          shipping_date: string | null
          status: string | null
          subject: string | null
          tax_completed_by: string | null
          tax_invoice_completed_at: string | null
          tax_invoice_date: string | null
          tax_invoice_requested_at: string | null
          terms: Json | null
          total_amount: number | null
          total_cost: number | null
          total_profit: number | null
          total_supply: number | null
          total_tax: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          created_by?: number | null
          customer_id?: number | null
          dealer_id?: number | null
          delete_reason?: string | null
          delivery_info?: string | null
          delivery_method?: string | null
          engineer_id?: number | null
          fail_reason?: string | null
          form_kind?: string | null
          note?: string | null
          opportunity_id?: number | null
          order_completed_at?: string | null
          order_completed_by?: string | null
          order_date?: string | null
          order_memo?: string | null
          order_request_memo?: string | null
          pdf_url?: string | null
          profit_rate?: number | null
          purchase_order_at?: string | null
          purchase_order_url?: string | null
          quote_date?: string | null
          quote_id?: number | null
          quote_number?: string | null
          quote_type?: string | null
          recipient?: string | null
          recipient_contact_id?: number | null
          revenue_date?: string | null
          shipping_date?: string | null
          status?: string | null
          subject?: string | null
          tax_completed_by?: string | null
          tax_invoice_completed_at?: string | null
          tax_invoice_date?: string | null
          tax_invoice_requested_at?: string | null
          terms?: Json | null
          total_amount?: number | null
          total_cost?: number | null
          total_profit?: number | null
          total_supply?: number | null
          total_tax?: number | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          created_by?: number | null
          customer_id?: number | null
          dealer_id?: number | null
          delete_reason?: string | null
          delivery_info?: string | null
          delivery_method?: string | null
          engineer_id?: number | null
          fail_reason?: string | null
          form_kind?: string | null
          note?: string | null
          opportunity_id?: number | null
          order_completed_at?: string | null
          order_completed_by?: string | null
          order_date?: string | null
          order_memo?: string | null
          order_request_memo?: string | null
          pdf_url?: string | null
          profit_rate?: number | null
          purchase_order_at?: string | null
          purchase_order_url?: string | null
          quote_date?: string | null
          quote_id?: number | null
          quote_number?: string | null
          quote_type?: string | null
          recipient?: string | null
          recipient_contact_id?: number | null
          revenue_date?: string | null
          shipping_date?: string | null
          status?: string | null
          subject?: string | null
          tax_completed_by?: string | null
          tax_invoice_completed_at?: string | null
          tax_invoice_date?: string | null
          tax_invoice_requested_at?: string | null
          terms?: Json | null
          total_amount?: number | null
          total_cost?: number | null
          total_profit?: number | null
          total_supply?: number | null
          total_tax?: number | null
        }
        Relationships: []
      }
      repairs: {
        Row: {
          created_at: string
          created_by: number | null
          customer_id: number | null
          customer_name: string
          expected_done_date: string | null
          hq_requested_at: string | null
          hq_returned_at: string | null
          item_type: string
          product_type: string | null
          quantity: number | null
          quote_id: number | null
          received_date: string
          repair_content: string | null
          repair_done_at: string | null
          repair_id: number
          repair_started_at: string | null
          serial_number: string | null
          shipped_at: string | null
          shipped_date: string | null
          special_type: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: number | null
          customer_id?: number | null
          customer_name: string
          expected_done_date?: string | null
          hq_requested_at?: string | null
          hq_returned_at?: string | null
          item_type?: string
          product_type?: string | null
          quantity?: number | null
          quote_id?: number | null
          received_date: string
          repair_content?: string | null
          repair_done_at?: string | null
          repair_id?: never
          repair_started_at?: string | null
          serial_number?: string | null
          shipped_at?: string | null
          shipped_date?: string | null
          special_type?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: number | null
          customer_id?: number | null
          customer_name?: string
          expected_done_date?: string | null
          hq_requested_at?: string | null
          hq_returned_at?: string | null
          item_type?: string
          product_type?: string | null
          quantity?: number | null
          quote_id?: number | null
          received_date?: string
          repair_content?: string | null
          repair_done_at?: string | null
          repair_id?: never
          repair_started_at?: string | null
          serial_number?: string | null
          shipped_at?: string | null
          shipped_date?: string | null
          special_type?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "repairs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "repairs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      repairs_backfill_backup_20260909: {
        Row: {
          repair_done_at: string | null
          repair_id: number | null
          repair_started_at: string | null
        }
        ComputedFields: never
        Insert: {
          repair_done_at?: string | null
          repair_id?: number | null
          repair_started_at?: string | null
        }
        Update: {
          repair_done_at?: string | null
          repair_id?: number | null
          repair_started_at?: string | null
        }
        Relationships: []
      }
      sales_activities: {
        Row: {
          activity_date: string
          activity_id: number
          activity_type: string
          contact_id: number | null
          content: string | null
          created_at: string
          customer_id: number
          engineer_id: number
          opportunity_id: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity_date: string
          activity_id?: number
          activity_type: string
          contact_id?: number | null
          content?: string | null
          created_at?: string
          customer_id: number
          engineer_id: number
          opportunity_id?: number | null
          updated_at?: string
        }
        Update: {
          activity_date?: string
          activity_id?: number
          activity_type?: string
          contact_id?: number | null
          content?: string | null
          created_at?: string
          customer_id?: number
          engineer_id?: number
          opportunity_id?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_activities_activity_type_fkey"
            columns: ["activity_type"]
            isOneToOne: false
            referencedRelation: "activity_types"
            referencedColumns: ["label"]
          },
          {
            foreignKeyName: "sales_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "sales_activities_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_activities_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "sales_activities_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "sales_opportunities"
            referencedColumns: ["opportunity_id"]
          },
        ]
      }
      sales_activities_backup_20261118: {
        Row: {
          activity_date: string | null
          activity_id: number | null
          activity_type: string | null
          contact_id: number | null
          content: string | null
          created_at: string | null
          customer_id: number | null
          engineer_id: number | null
          opportunity_id: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          activity_date?: string | null
          activity_id?: number | null
          activity_type?: string | null
          contact_id?: number | null
          content?: string | null
          created_at?: string | null
          customer_id?: number | null
          engineer_id?: number | null
          opportunity_id?: number | null
          updated_at?: string | null
        }
        Update: {
          activity_date?: string | null
          activity_id?: number | null
          activity_type?: string | null
          contact_id?: number | null
          content?: string | null
          created_at?: string | null
          customer_id?: number | null
          engineer_id?: number | null
          opportunity_id?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      sales_opportunities: {
        Row: {
          business: string | null
          closed_at: string | null
          competitor: string | null
          created_at: string
          created_by: number | null
          customer_id: number
          engineer_id: number
          expected_amount: number | null
          expected_close: string | null
          kind: string | null
          lost_at: string | null
          lost_note: string | null
          lost_reason: string | null
          lost_reason_id: number | null
          memo: string | null
          opportunity_id: number
          partner_contact_id: number | null
          partner_id: number | null
          request_note: string | null
          source_kind: string | null
          stage: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business?: string | null
          closed_at?: string | null
          competitor?: string | null
          created_at?: string
          created_by?: number | null
          customer_id: number
          engineer_id: number
          expected_amount?: number | null
          expected_close?: string | null
          kind?: string | null
          lost_at?: string | null
          lost_note?: string | null
          lost_reason?: string | null
          lost_reason_id?: number | null
          memo?: string | null
          opportunity_id?: number
          partner_contact_id?: number | null
          partner_id?: number | null
          request_note?: string | null
          source_kind?: string | null
          stage?: string
          title: string
          updated_at?: string
        }
        Update: {
          business?: string | null
          closed_at?: string | null
          competitor?: string | null
          created_at?: string
          created_by?: number | null
          customer_id?: number
          engineer_id?: number
          expected_amount?: number | null
          expected_close?: string | null
          kind?: string | null
          lost_at?: string | null
          lost_note?: string | null
          lost_reason?: string | null
          lost_reason_id?: number | null
          memo?: string | null
          opportunity_id?: number
          partner_contact_id?: number | null
          partner_id?: number | null
          request_note?: string | null
          source_kind?: string | null
          stage?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_opportunities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "sales_opportunities_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_opportunities_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "sales_opportunities_lost_reason_id_fkey"
            columns: ["lost_reason_id"]
            isOneToOne: false
            referencedRelation: "lost_reasons"
            referencedColumns: ["reason_id"]
          },
          {
            foreignKeyName: "sales_opportunities_partner_contact_id_fkey"
            columns: ["partner_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "sales_opportunities_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      sales_targets: {
        Row: {
          created_at: string | null
          engineer_id: number | null
          order_target_amount: number | null
          quarter: number | null
          target_amount: number
          target_id: number
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          engineer_id?: number | null
          order_target_amount?: number | null
          quarter?: number | null
          target_amount: number
          target_id?: never
          year: number
        }
        Update: {
          created_at?: string | null
          engineer_id?: number | null
          order_target_amount?: number | null
          quarter?: number | null
          target_amount?: number
          target_id?: never
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_targets_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      semi_actions: {
        Row: {
          action: string
          action_id: number
          created_at: string
          due_date: string
          note: string | null
          owner_id: number | null
          owner_name: string
          priority: string
          project_id: number
          report_id: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          action_id?: never
          created_at?: string
          due_date: string
          note?: string | null
          owner_id?: number | null
          owner_name: string
          priority?: string
          project_id: number
          report_id: number
          status?: string
          updated_at?: string
        }
        Update: {
          action?: string
          action_id?: never
          created_at?: string
          due_date?: string
          note?: string | null
          owner_id?: number | null
          owner_name?: string
          priority?: string
          project_id?: number
          report_id?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "semi_actions_owner_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "semi_actions_project_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "semi_projects"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "semi_actions_report_fkey"
            columns: ["report_id", "project_id"]
            isOneToOne: false
            referencedRelation: "semi_contact_reports"
            referencedColumns: ["report_id", "project_id"]
          },
        ]
      }
      semi_contact_reports: {
        Row: {
          author_id: number
          contact_date: string
          contact_method: string
          created_at: string
          customer_contact: string | null
          detail: NonNullable<Json>
          fact: string | null
          next_contact_date: string | null
          project_id: number
          purpose: string | null
          report_id: number
          updated_at: string
          updated_by: number | null
        }
        ComputedFields: never
        Insert: {
          author_id: number
          contact_date: string
          contact_method: string
          created_at?: string
          customer_contact?: string | null
          detail?: NonNullable<Json>
          fact?: string | null
          next_contact_date?: string | null
          project_id: number
          purpose?: string | null
          report_id?: never
          updated_at?: string
          updated_by?: number | null
        }
        Update: {
          author_id?: number
          contact_date?: string
          contact_method?: string
          created_at?: string
          customer_contact?: string | null
          detail?: NonNullable<Json>
          fact?: string | null
          next_contact_date?: string | null
          project_id?: number
          purpose?: string | null
          report_id?: never
          updated_at?: string
          updated_by?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "semi_contact_reports_author_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "semi_contact_reports_project_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "semi_projects"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "semi_contact_reports_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      semi_project_sequence: {
        Row: {
          period_year: number
          seq: number
        }
        ComputedFields: never
        Insert: {
          period_year: number
          seq?: number
        }
        Update: {
          period_year?: number
          seq?: number
        }
        Relationships: []
      }
      semi_projects: {
        Row: {
          created_at: string
          created_by: number
          customer_name: string
          period_year: number | null
          project_id: number
          project_no: string
          seq: number | null
          site_dept: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: number
          customer_name: string
          period_year?: number | null
          project_id?: never
          project_no: string
          seq?: number | null
          site_dept?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: number
          customer_name?: string
          period_year?: number | null
          project_id?: never
          project_no?: string
          seq?: number | null
          site_dept?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "semi_projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      service_attachments: {
        Row: {
          attachment_id: number
          byte_size: number | null
          content_type: string | null
          created_at: string
          file_name: string
          file_path: string
          service_id: number
          sort_order: number
          uploaded_by: number | null
        }
        ComputedFields: never
        Insert: {
          attachment_id?: never
          byte_size?: number | null
          content_type?: string | null
          created_at?: string
          file_name: string
          file_path: string
          service_id: number
          sort_order?: number
          uploaded_by?: number | null
        }
        Update: {
          attachment_id?: never
          byte_size?: number | null
          content_type?: string | null
          created_at?: string
          file_name?: string
          file_path?: string
          service_id?: number
          sort_order?: number
          uploaded_by?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "service_attachments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "service_history"
            referencedColumns: ["service_id"]
          },
          {
            foreignKeyName: "service_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      service_engineers: {
        Row: {
          engineer_id: number | null
          id: number
          service_id: number | null
        }
        ComputedFields: never
        Insert: {
          engineer_id?: number | null
          id?: number
          service_id?: number | null
        }
        Update: {
          engineer_id?: number | null
          id?: number
          service_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "service_engineers_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "service_engineers_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "service_history"
            referencedColumns: ["service_id"]
          },
        ]
      }
      service_history: {
        Row: {
          contact_id: number | null
          customer_id: number | null
          device_id: number | null
          end_time: string | null
          etc_notes: string | null
          is_paid: boolean | null
          report_url: string | null
          service_id: number
          service_notes: string | null
          service_type: string | null
          start_time: string | null
          visit_date: string | null
          visit_date_old: string | null
          visit_year: string | null
          visitor: string | null
          work_hours: number | null
        }
        ComputedFields: never
        Insert: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_date_old?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Update: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_date_old?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_service_customer"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "service_history_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "service_history_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["device_id"]
          },
        ]
      }
      service_history_backup_20260824: {
        Row: {
          contact_id: number | null
          customer_id: number | null
          device_id: number | null
          end_time: string | null
          etc_notes: string | null
          is_paid: boolean | null
          report_url: string | null
          service_id: number | null
          service_notes: string | null
          service_type: string | null
          start_time: string | null
          visit_date: string | null
          visit_year: string | null
          visitor: string | null
          work_hours: number | null
        }
        ComputedFields: never
        Insert: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number | null
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Update: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number | null
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Relationships: []
      }
      service_history_backup_20260909: {
        Row: {
          contact_id: number | null
          customer_id: number | null
          device_id: number | null
          end_time: string | null
          etc_notes: string | null
          is_paid: boolean | null
          report_url: string | null
          service_id: number | null
          service_notes: string | null
          service_type: string | null
          start_time: string | null
          visit_date: string | null
          visit_date_old: string | null
          visit_year: string | null
          visitor: string | null
          work_hours: number | null
        }
        ComputedFields: never
        Insert: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number | null
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_date_old?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Update: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number | null
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_date_old?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Relationships: []
      }
      service_history_empty_backup_20261120: {
        Row: {
          contact_id: number | null
          customer_id: number | null
          device_id: number | null
          end_time: string | null
          etc_notes: string | null
          is_paid: boolean | null
          report_url: string | null
          service_id: number | null
          service_notes: string | null
          service_type: string | null
          start_time: string | null
          visit_date: string | null
          visit_date_old: string | null
          visit_year: string | null
          visitor: string | null
          work_hours: number | null
        }
        ComputedFields: never
        Insert: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number | null
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_date_old?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Update: {
          contact_id?: number | null
          customer_id?: number | null
          device_id?: number | null
          end_time?: string | null
          etc_notes?: string | null
          is_paid?: boolean | null
          report_url?: string | null
          service_id?: number | null
          service_notes?: string | null
          service_type?: string | null
          start_time?: string | null
          visit_date?: string | null
          visit_date_old?: string | null
          visit_year?: string | null
          visitor?: string | null
          work_hours?: number | null
        }
        Relationships: []
      }
      service_install_prep: {
        Row: {
          contact: string | null
          counterpart: string | null
          created_at: string
          done_at: string | null
          done_by: number | null
          item_key: string
          note: string | null
          planned_at: string | null
          prep_id: number
          service_id: number
          status: string
          updated_at: string
          vendor: string | null
        }
        ComputedFields: never
        Insert: {
          contact?: string | null
          counterpart?: string | null
          created_at?: string
          done_at?: string | null
          done_by?: number | null
          item_key: string
          note?: string | null
          planned_at?: string | null
          prep_id?: never
          service_id: number
          status?: string
          updated_at?: string
          vendor?: string | null
        }
        Update: {
          contact?: string | null
          counterpart?: string | null
          created_at?: string
          done_at?: string | null
          done_by?: number | null
          item_key?: string
          note?: string | null
          planned_at?: string | null
          prep_id?: never
          service_id?: number
          status?: string
          updated_at?: string
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_install_prep_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "service_install_prep_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "service_history"
            referencedColumns: ["service_id"]
          },
        ]
      }
      showroom_devices: {
        Row: {
          created_at: string
          daily_hours: number
          device_id: number
          device_status: string
          is_active: boolean
          note: string | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_hours?: number
          device_id: number
          device_status?: string
          is_active?: boolean
          note?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          daily_hours?: number
          device_id?: number
          device_status?: string
          is_active?: boolean
          note?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "showroom_devices_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: true
            referencedRelation: "devices"
            referencedColumns: ["device_id"]
          },
        ]
      }
      showroom_sites: {
        Row: {
          created_at: string
          customer_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: number
        }
        Update: {
          created_at?: string
          customer_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "showroom_sites_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: true
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      showroom_usage: {
        Row: {
          carried_out: boolean
          content: string | null
          created_at: string
          created_by: number
          customer_dept: string | null
          customer_id: number | null
          deleted_at: string | null
          device_id: number
          document_id: number | null
          end_time: string
          expected_cost: number | null
          expected_result: string | null
          follow_up: string | null
          issue: string | null
          nda_status: string | null
          note: string | null
          project_name: string | null
          purpose: string
          quote_id: number | null
          request_id: number | null
          result: string | null
          result_category: string | null
          sample_material: string | null
          start_time: string
          updated_at: string
          usage_date: string
          usage_id: number
          work_hours: number
        }
        ComputedFields: never
        Insert: {
          carried_out?: boolean
          content?: string | null
          created_at?: string
          created_by: number
          customer_dept?: string | null
          customer_id?: number | null
          deleted_at?: string | null
          device_id: number
          document_id?: number | null
          end_time: string
          expected_cost?: number | null
          expected_result?: string | null
          follow_up?: string | null
          issue?: string | null
          nda_status?: string | null
          note?: string | null
          project_name?: string | null
          purpose: string
          quote_id?: number | null
          request_id?: number | null
          result?: string | null
          result_category?: string | null
          sample_material?: string | null
          start_time: string
          updated_at?: string
          usage_date: string
          usage_id?: never
          work_hours: number
        }
        Update: {
          carried_out?: boolean
          content?: string | null
          created_at?: string
          created_by?: number
          customer_dept?: string | null
          customer_id?: number | null
          deleted_at?: string | null
          device_id?: number
          document_id?: number | null
          end_time?: string
          expected_cost?: number | null
          expected_result?: string | null
          follow_up?: string | null
          issue?: string | null
          nda_status?: string | null
          note?: string | null
          project_name?: string | null
          purpose?: string
          quote_id?: number | null
          request_id?: number | null
          result?: string | null
          result_category?: string | null
          sample_material?: string | null
          start_time?: string
          updated_at?: string
          usage_date?: string
          usage_id?: never
          work_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "showroom_usage_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "showroom_usage_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "showroom_usage_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "showroom_devices"
            referencedColumns: ["device_id"]
          },
          {
            foreignKeyName: "showroom_usage_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "approval_documents"
            referencedColumns: ["document_id"]
          },
          {
            foreignKeyName: "showroom_usage_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["quote_id"]
          },
          {
            foreignKeyName: "showroom_usage_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "approval_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      showroom_usage_engineers: {
        Row: {
          engineer_id: number
          usage_id: number
        }
        ComputedFields: never
        Insert: {
          engineer_id: number
          usage_id: number
        }
        Update: {
          engineer_id?: number
          usage_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "showroom_usage_engineers_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "showroom_usage_engineers_usage_id_fkey"
            columns: ["usage_id"]
            isOneToOne: false
            referencedRelation: "showroom_usage"
            referencedColumns: ["usage_id"]
          },
        ]
      }
      site_promote_20261118: {
        Row: {
          new_company_name: string
          new_company_status: string | null
          new_site_name: string | null
          parent_customer_id: number | null
          site_customer_id: number
        }
        ComputedFields: never
        Insert: {
          new_company_name: string
          new_company_status?: string | null
          new_site_name?: string | null
          parent_customer_id?: number | null
          site_customer_id: number
        }
        Update: {
          new_company_name?: string
          new_company_status?: string | null
          new_site_name?: string | null
          parent_customer_id?: number | null
          site_customer_id?: number
        }
        Relationships: []
      }
      suggestions: {
        Row: {
          admin_reply: string | null
          category: string
          content: string
          created_at: string
          engineer_id: number
          image_urls: string[]
          replied_at: string | null
          replied_by: number | null
          status: string
          suggestion_id: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_reply?: string | null
          category?: string
          content: string
          created_at?: string
          engineer_id: number
          image_urls?: string[]
          replied_at?: string | null
          replied_by?: number | null
          status?: string
          suggestion_id?: number
          title: string
          updated_at?: string
        }
        Update: {
          admin_reply?: string | null
          category?: string
          content?: string
          created_at?: string
          engineer_id?: number
          image_urls?: string[]
          replied_at?: string | null
          replied_by?: number | null
          status?: string
          suggestion_id?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suggestions_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "suggestions_replied_by_fkey"
            columns: ["replied_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      tasks: {
        Row: {
          activity_type: string | null
          created_at: string
          created_by: number | null
          done_at: string | null
          due_date: string | null
          engineer_id: number
          kind: string
          memo: string | null
          ref_id: number | null
          ref_type: string | null
          task_id: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity_type?: string | null
          created_at?: string
          created_by?: number | null
          done_at?: string | null
          due_date?: string | null
          engineer_id: number
          kind?: string
          memo?: string | null
          ref_id?: number | null
          ref_type?: string | null
          task_id?: number
          title: string
          updated_at?: string
        }
        Update: {
          activity_type?: string | null
          created_at?: string
          created_by?: number | null
          done_at?: string | null
          due_date?: string | null
          engineer_id?: number
          kind?: string
          memo?: string | null
          ref_id?: number | null
          ref_type?: string | null
          task_id?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
          {
            foreignKeyName: "tasks_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
      team_permissions: {
        Row: {
          perm_key: string
          team_id: number
        }
        ComputedFields: never
        Insert: {
          perm_key: string
          team_id: number
        }
        Update: {
          perm_key?: string
          team_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "team_permissions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          can_switch_division: boolean
          can_view_admin: boolean
          can_view_customers: boolean
          can_view_dashboard: boolean
          can_view_leads: boolean
          can_view_pipeline: boolean
          can_view_quote: boolean
          can_view_sales_mgmt: boolean
          display_order: number
          division: string
          id: number
          in_sales_stats: boolean
          is_special: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          can_switch_division?: boolean
          can_view_admin?: boolean
          can_view_customers?: boolean
          can_view_dashboard?: boolean
          can_view_leads?: boolean
          can_view_pipeline?: boolean
          can_view_quote?: boolean
          can_view_sales_mgmt?: boolean
          display_order?: number
          division?: string
          id?: number
          in_sales_stats?: boolean
          is_special?: boolean
          name: string
        }
        Update: {
          can_switch_division?: boolean
          can_view_admin?: boolean
          can_view_customers?: boolean
          can_view_dashboard?: boolean
          can_view_leads?: boolean
          can_view_pipeline?: boolean
          can_view_quote?: boolean
          can_view_sales_mgmt?: boolean
          display_order?: number
          division?: string
          id?: number
          in_sales_stats?: boolean
          is_special?: boolean
          name?: string
        }
        Relationships: []
      }
      text_snippets: {
        Row: {
          body: string
          created_at: string
          division: string | null
          kind: string
          owner_engineer_id: number
          scope: string
          snippet_id: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          division?: string | null
          kind: string
          owner_engineer_id: number
          scope: string
          snippet_id?: number
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          division?: string | null
          kind?: string
          owner_engineer_id?: number
          scope?: string
          snippet_id?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "text_snippets_owner_engineer_id_fkey"
            columns: ["owner_engineer_id"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["engineer_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_price_list_import: {
        Args: {
          p_applied_by: number
          p_file_name: string
          p_rows: Json
          p_sheet_name: string
          p_valid_text: string
        }
        Returns: Json
      }
      bump_inquiry_seq: {
        Args: { p_period: string; p_seq: number; p_type: string }
        Returns: undefined
      }
      cancel_inquiry: { Args: { p_id: string }; Returns: string }
      claim_inquiry_seq: {
        Args: { p_period: string; p_type: string }
        Returns: number
      }
      claim_semi_project_seq: { Args: { p_year: number }; Returns: number }
      convert_company_to_agency: {
        Args: { p_company_id: number; p_dry_run?: boolean }
        Returns: Json
      }
      count_inquiries_by_type: {
        Args: { p_owner: number; p_q: string; p_status: string; p_year: number }
        Returns: {
          inquiry_type: string
          n: number
        }[]
      }
      create_opportunity_full: {
        Args: {
          p_company_id: number
          p_company_name: string
          p_company_name_en: string
          p_company_phone: string
          p_contact_ids: number[]
          p_created_by: number
          p_engineer_id: number
          p_expected_amount: number
          p_expected_close: string
          p_is_agency: boolean
          p_kind: string
          p_memo: string
          p_partner_contact_id: number
          p_partner_id: number
          p_request_note: string
          p_site_address: string
          p_site_id: number
          p_site_name: string
          p_site_phone: string
          p_source_kind: string
          p_stage: string
          p_title: string
        }
        Returns: number
      }
      create_quote: {
        Args: {
          p_date: string
          p_expenses: Json
          p_items: Json
          p_quote: Json
          p_repair_id?: number
        }
        Returns: {
          quote_id: number
          quote_number: string
          repair_linked: boolean
          seq: number
        }[]
      }
      current_engineer_id: { Args: Record<PropertyKey, never>; Returns: number }
      engineer_in_my_division: { Args: { target: number }; Returns: boolean }
      has_menu_perm: { Args: { p_key: string }; Returns: boolean }
      has_team_perm: { Args: { perm: string }; Returns: boolean }
      i_am_division_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      i_am_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      inquiry_list_extras: {
        Args: { p_ids: string[] }
        Returns: {
          inquiry_id: string
          last_body: string
          last_file_name: string
          last_reply_date: string
          reply_count: number
          reply_file_count: number
        }[]
      }
      inquiry_search_base: {
        Args: { p_owner: number; p_q: string; p_status: string; p_year: number }
        Returns: {
          cancelled_at: string | null
          created_at: string
          created_by: number | null
          customer_id: number | null
          device_id: number | null
          equipment_series: string | null
          id: string
          inquiry_no: string
          inquiry_type: string
          is_backfill: boolean
          issued_date: string
          period_key: string
          seq: number
          status: string
          title: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "inquiries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      inquiry_search_words: { Args: { p_q: string }; Returns: string[] }
      inquiry_snippet: {
        Args: { p_body: string; p_word: string }
        Returns: string
      }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      mark_log_restocked: { Args: { p_log_id: number }; Returns: undefined }
      merge_customer_sites: {
        Args: { dry_run?: boolean; from_ids: number[]; keep_id: number }
        Returns: Json
      }
      my_division_code: { Args: Record<PropertyKey, never>; Returns: string }
      my_engineer_id: { Args: Record<PropertyKey, never>; Returns: number }
      next_quote_seq: {
        Args: { p_date: string; p_engineer_id: number }
        Returns: number
      }
      search_inquiries: {
        Args: {
          p_limit: number
          p_offset: number
          p_owner: number
          p_q: string
          p_status: string
          p_type: string
          p_year: number
        }
        Returns: {
          created_by: number
          id: string
          inquiry_no: string
          inquiry_type: string
          issued_date: string
          match_files: string[]
          owner_name: string
          owner_position: string
          seq: number
          snippet: string
          status: string
          title: string
        }[]
      }
      to_timestamp_or_null: { Args: { v: string }; Returns: string }
      to_year_or_null: { Args: { v: string }; Returns: number }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
