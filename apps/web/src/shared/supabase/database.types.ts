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
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      activities: {
        Row: {
          channel: string
          company_id: number | null
          contact_id: number | null
          created_at: string
          deal_id: number | null
          direction: string
          id: number
          occurred_at: string
          summary: string
          user_id: string | null
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          channel: string
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          deal_id?: number | null
          direction: string
          id?: number
          occurred_at: string
          summary: string
          user_id?: string | null
          via_agent?: boolean
        }
        Update: {
          channel?: string
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          deal_id?: number | null
          direction?: string
          id?: number
          occurred_at?: string
          summary?: string
          user_id?: string | null
          via_agent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "activities_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          detail: string | null
          entity: string
          entity_id: string | null
          id: number
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          entity: string
          entity_id?: string | null
          id?: number
          via_agent?: boolean
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          entity?: string
          entity_id?: string | null
          id?: number
          via_agent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          annual_revenue_usd: number | null
          business_unit: string | null
          contact_page_url: string | null
          country: string
          created_at: string
          customer_markets: NonNullable<Json>
          customer_types: NonNullable<Json>
          description: string | null
          employee_count: number | null
          employees_as_of: string | null
          employees_max: number | null
          employees_min: number | null
          export_proof: string | null
          general_email: string | null
          general_phone: string | null
          hq_country: string | null
          id: number
          incorporation_country: string | null
          industry: string
          is_client: boolean
          israel_connection: string | null
          linkedin_page_url: string | null
          model_primary: string | null
          model_secondary: string | null
          name: string
          notes: string | null
          origin: string
          outreach_owner_id: string | null
          ownership: string | null
          parent_company: string | null
          registry_number: string | null
          revenue_basis: string | null
          revenue_fiscal_year: number | null
          revenue_original: string | null
          revenue_usd_max: number | null
          revenue_usd_min: number | null
          routes_source_url: string | null
          sector: string | null
          subsector: string | null
          updated_at: string
          via_agent: boolean
          website: string | null
        }
        ComputedFields: never
        Insert: {
          annual_revenue_usd?: number | null
          business_unit?: string | null
          contact_page_url?: string | null
          country?: string
          created_at?: string
          customer_markets?: NonNullable<Json>
          customer_types?: NonNullable<Json>
          description?: string | null
          employee_count?: number | null
          employees_as_of?: string | null
          employees_max?: number | null
          employees_min?: number | null
          export_proof?: string | null
          general_email?: string | null
          general_phone?: string | null
          hq_country?: string | null
          id?: number
          incorporation_country?: string | null
          industry: string
          is_client?: boolean
          israel_connection?: string | null
          linkedin_page_url?: string | null
          model_primary?: string | null
          model_secondary?: string | null
          name: string
          notes?: string | null
          origin?: string
          outreach_owner_id?: string | null
          ownership?: string | null
          parent_company?: string | null
          registry_number?: string | null
          revenue_basis?: string | null
          revenue_fiscal_year?: number | null
          revenue_original?: string | null
          revenue_usd_max?: number | null
          revenue_usd_min?: number | null
          routes_source_url?: string | null
          sector?: string | null
          subsector?: string | null
          updated_at?: string
          via_agent?: boolean
          website?: string | null
        }
        Update: {
          annual_revenue_usd?: number | null
          business_unit?: string | null
          contact_page_url?: string | null
          country?: string
          created_at?: string
          customer_markets?: NonNullable<Json>
          customer_types?: NonNullable<Json>
          description?: string | null
          employee_count?: number | null
          employees_as_of?: string | null
          employees_max?: number | null
          employees_min?: number | null
          export_proof?: string | null
          general_email?: string | null
          general_phone?: string | null
          hq_country?: string | null
          id?: number
          incorporation_country?: string | null
          industry?: string
          is_client?: boolean
          israel_connection?: string | null
          linkedin_page_url?: string | null
          model_primary?: string | null
          model_secondary?: string | null
          name?: string
          notes?: string | null
          origin?: string
          outreach_owner_id?: string | null
          ownership?: string | null
          parent_company?: string | null
          registry_number?: string | null
          revenue_basis?: string | null
          revenue_fiscal_year?: number | null
          revenue_original?: string | null
          revenue_usd_max?: number | null
          revenue_usd_min?: number | null
          routes_source_url?: string | null
          sector?: string | null
          subsector?: string | null
          updated_at?: string
          via_agent?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_outreach_owner_id_fkey"
            columns: ["outreach_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_aliases: {
        Row: {
          company_id: number
          created_at: string
          id: number
          name: string
          name_key: string
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: number
          created_at?: string
          id?: number
          name: string
          name_key: string
          source_url?: string | null
        }
        Update: {
          company_id?: number
          created_at?: string
          id?: number
          name?: string
          name_key?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_aliases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_markets: {
        Row: {
          checked_at: string
          company_id: number
          fit: string
          id: number
          market: string
          note: string | null
          source_id: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          company_id: number
          fit: string
          id?: number
          market: string
          note?: string | null
          source_id?: number | null
          status: string
        }
        Update: {
          checked_at?: string
          company_id?: number
          fit?: string
          id?: number
          market?: string
          note?: string | null
          source_id?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_markets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_markets_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          company_id: number | null
          country: string | null
          created_at: string
          department: string
          email: string | null
          full_name: string
          id: number
          job_title: string | null
          linkedin_url: string | null
          opted_out_at: string | null
          phone: string | null
          preferred_channel: string | null
          preferred_language: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          verified_source: string | null
          whatsapp_consent: boolean
        }
        ComputedFields: never
        Insert: {
          company_id?: number | null
          country?: string | null
          created_at?: string
          department: string
          email?: string | null
          full_name: string
          id?: number
          job_title?: string | null
          linkedin_url?: string | null
          opted_out_at?: string | null
          phone?: string | null
          preferred_channel?: string | null
          preferred_language?: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
          verified_source?: string | null
          whatsapp_consent?: boolean
        }
        Update: {
          company_id?: number | null
          country?: string | null
          created_at?: string
          department?: string
          email?: string | null
          full_name?: string
          id?: number
          job_title?: string | null
          linkedin_url?: string | null
          opted_out_at?: string | null
          phone?: string | null
          preferred_channel?: string | null
          preferred_language?: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
          verified_source?: string | null
          whatsapp_consent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          actual_revenue_usd: number
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string
          expected_value_usd: number
          followups_sent: number
          id: number
          last_activity_at: string
          lead_card_id: number | null
          owner_id: string | null
          stage: string
          stage_changed_at: string
          status: string
          title: string
          workflow_id: number
        }
        ComputedFields: never
        Insert: {
          actual_revenue_usd?: number
          close_note?: string | null
          close_reason?: string | null
          closed_at?: string | null
          company_id: number
          created_at?: string
          deal_model: string
          expected_value_usd?: number
          followups_sent?: number
          id?: number
          last_activity_at?: string
          lead_card_id?: number | null
          owner_id?: string | null
          stage: string
          stage_changed_at?: string
          status?: string
          title: string
          workflow_id: number
        }
        Update: {
          actual_revenue_usd?: number
          close_note?: string | null
          close_reason?: string | null
          closed_at?: string | null
          company_id?: number
          created_at?: string
          deal_model?: string
          expected_value_usd?: number
          followups_sent?: number
          id?: number
          last_activity_at?: string
          lead_card_id?: number | null
          owner_id?: string | null
          stage?: string
          stage_changed_at?: string
          status?: string
          title?: string
          workflow_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_lead_card_id_fkey"
            columns: ["lead_card_id"]
            isOneToOne: true
            referencedRelation: "lead_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      do_not_contact_entries: {
        Row: {
          contact_id: number | null
          created_at: string
          created_by: string | null
          id: number
          kind: string
          reason: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: number | null
          created_at?: string
          created_by?: string | null
          id?: number
          kind: string
          reason?: string | null
          value: string
        }
        Update: {
          contact_id?: number | null
          created_at?: string
          created_by?: string | null
          id?: number
          kind?: string
          reason?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "do_not_contact_entries_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "do_not_contact_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      drafts: {
        Row: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          deal_id: number | null
          id: number
          kind: string
          language: string
          lead_card_id: number | null
          original_content: string | null
          recipient_email: string | null
          recipient_linkedin: string | null
          recipient_phone: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sent_at: string | null
          sent_by: string | null
          status: string
          subject: string | null
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          channel?: string
          company_id?: number | null
          contact_id?: number | null
          content: string
          created_at?: string
          created_by?: string
          deal_id?: number | null
          id?: number
          kind: string
          language: string
          lead_card_id?: number | null
          original_content?: string | null
          recipient_email?: string | null
          recipient_linkedin?: string | null
          recipient_phone?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          subject?: string | null
          via_agent?: boolean
        }
        Update: {
          channel?: string
          company_id?: number | null
          contact_id?: number | null
          content?: string
          created_at?: string
          created_by?: string
          deal_id?: number | null
          id?: number
          kind?: string
          language?: string
          lead_card_id?: number | null
          original_content?: string | null
          recipient_email?: string | null
          recipient_linkedin?: string | null
          recipient_phone?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          subject?: string | null
          via_agent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "drafts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_lead_card_id_fkey"
            columns: ["lead_card_id"]
            isOneToOne: false
            referencedRelation: "lead_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_facts: {
        Row: {
          checked_at: string
          company_id: number
          entity_covered: string | null
          field: string
          id: number
          quote: string | null
          search_session_id: number | null
          source_id: number
          value: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          company_id: number
          entity_covered?: string | null
          field: string
          id?: number
          quote?: string | null
          search_session_id?: number | null
          source_id: number
          value: string
        }
        Update: {
          checked_at?: string
          company_id?: number
          entity_covered?: string | null
          field?: string
          id?: number
          quote?: string | null
          search_session_id?: number | null
          source_id?: number
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "evidence_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_facts_search_session_id_fkey"
            columns: ["search_session_id"]
            isOneToOne: false
            referencedRelation: "search_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_facts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_sources: {
        Row: {
          id: number
          kind: string
          published_on: string | null
          retrieved_at: string
          title: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          kind: string
          published_on?: string | null
          retrieved_at?: string
          title?: string | null
          url: string
        }
        Update: {
          id?: number
          kind?: string
          published_on?: string | null
          retrieved_at?: string
          title?: string | null
          url?: string
        }
        Relationships: []
      }
      excluded_companies: {
        Row: {
          category: string | null
          company_id: number | null
          created_at: string
          domain: string | null
          excluded_by: string | null
          id: number
          name: string
          name_key: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          company_id?: number | null
          created_at?: string
          domain?: string | null
          excluded_by?: string | null
          id?: number
          name: string
          name_key: string
          reason?: string | null
        }
        Update: {
          category?: string | null
          company_id?: number | null
          created_at?: string
          domain?: string | null
          excluded_by?: string | null
          id?: number
          name?: string
          name_key?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "excluded_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "excluded_companies_excluded_by_fkey"
            columns: ["excluded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_cards: {
        Row: {
          business_need: string
          company_id: number
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string
          evidence_quote: string
          evidence_source_id: number
          flags: NonNullable<Json>
          id: number
          need_type: string
          opened_at: string | null
          originator: string | null
          owner_id: string | null
          proposed_service: string | null
          reason_to_act: string | null
          relationship_role: string
          replied_at: string | null
          review_seconds: number | null
          search_session_id: number | null
          search_template_id: number | null
          search_template_version_id: number | null
          service_code: string | null
          status: string
          subsector_fit: string | null
          target_country: string
          trigger_checked_at: string | null
          trigger_kind: string | null
          trigger_live: boolean | null
          trigger_strength: string | null
          unknowns: NonNullable<Json>
          verdict: string | null
          verdict_reason: string | null
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          business_need: string
          company_id: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          decision_reason?: string | null
          defer_until?: string | null
          evidence_check?: string
          evidence_date: string
          evidence_quote: string
          evidence_source_id: number
          flags?: NonNullable<Json>
          id?: number
          need_type: string
          opened_at?: string | null
          originator?: string | null
          owner_id?: string | null
          proposed_service?: string | null
          reason_to_act?: string | null
          relationship_role: string
          replied_at?: string | null
          review_seconds?: number | null
          search_session_id?: number | null
          search_template_id?: number | null
          search_template_version_id?: number | null
          service_code?: string | null
          status: string
          subsector_fit?: string | null
          target_country: string
          trigger_checked_at?: string | null
          trigger_kind?: string | null
          trigger_live?: boolean | null
          trigger_strength?: string | null
          unknowns?: NonNullable<Json>
          verdict?: string | null
          verdict_reason?: string | null
          via_agent?: boolean
        }
        Update: {
          business_need?: string
          company_id?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          decision_reason?: string | null
          defer_until?: string | null
          evidence_check?: string
          evidence_date?: string
          evidence_quote?: string
          evidence_source_id?: number
          flags?: NonNullable<Json>
          id?: number
          need_type?: string
          opened_at?: string | null
          originator?: string | null
          owner_id?: string | null
          proposed_service?: string | null
          reason_to_act?: string | null
          relationship_role?: string
          replied_at?: string | null
          review_seconds?: number | null
          search_session_id?: number | null
          search_template_id?: number | null
          search_template_version_id?: number | null
          service_code?: string | null
          status?: string
          subsector_fit?: string | null
          target_country?: string
          trigger_checked_at?: string | null
          trigger_kind?: string | null
          trigger_live?: boolean | null
          trigger_strength?: string | null
          unknowns?: NonNullable<Json>
          verdict?: string | null
          verdict_reason?: string | null
          via_agent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "lead_cards_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_cards_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_cards_evidence_source_id_fkey"
            columns: ["evidence_source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_cards_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_cards_search_session_id_fkey"
            columns: ["search_session_id"]
            isOneToOne: false
            referencedRelation: "search_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_cards_search_template_id_fkey"
            columns: ["search_template_id"]
            isOneToOne: false
            referencedRelation: "search_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_cards_search_template_version_id_fkey"
            columns: ["search_template_version_id"]
            isOneToOne: false
            referencedRelation: "search_template_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          attendees: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          deal_id: number | null
          decisions: string | null
          duration_minutes: number
          id: number
          location: string | null
          organizer_id: string | null
          scheduled_at: string
          status: string
          summary: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          attendees?: string | null
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          deal_id?: number | null
          decisions?: string | null
          duration_minutes?: number
          id?: number
          location?: string | null
          organizer_id?: string | null
          scheduled_at: string
          status?: string
          summary?: string | null
          title: string
        }
        Update: {
          attendees?: string | null
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          deal_id?: number | null
          decisions?: string | null
          duration_minutes?: number
          id?: number
          location?: string | null
          organizer_id?: string | null
          scheduled_at?: string
          status?: string
          summary?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_organizer_id_fkey"
            columns: ["organizer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          body: string
          id: number
          kind: string
          language: string
          name: string
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          id?: number
          kind: string
          language: string
          name: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          id?: number
          kind?: string
          language?: string
          name?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      offerings: {
        Row: {
          code: string
          line: string
          name_en: string
          name_he: string
          sort: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          line: string
          name_en: string
          name_he: string
          sort: number
          status: string
          updated_at?: string
        }
        Update: {
          code?: string
          line?: string
          name_en?: string
          name_he?: string
          sort?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          email: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          email: string
          id?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          email?: string
          id?: string
        }
        Relationships: []
      }
      search_sessions: {
        Row: {
          batch_size: number
          candidates_found: number
          cards_created: number
          companies_checked: number
          created_at: string
          duplicates: number
          error: string | null
          filtered: number
          finished_at: string | null
          id: number
          lead_card_id: number | null
          requested_by: string | null
          search_template_id: number
          search_template_version_id: number
          started_at: string | null
          status: string
          summary: string | null
          via_agent: boolean
          watch_list_id: number | null
        }
        ComputedFields: never
        Insert: {
          batch_size: number
          candidates_found?: number
          cards_created?: number
          companies_checked?: number
          created_at?: string
          duplicates?: number
          error?: string | null
          filtered?: number
          finished_at?: string | null
          id?: number
          lead_card_id?: number | null
          requested_by?: string | null
          search_template_id: number
          search_template_version_id: number
          started_at?: string | null
          status?: string
          summary?: string | null
          via_agent?: boolean
          watch_list_id?: number | null
        }
        Update: {
          batch_size?: number
          candidates_found?: number
          cards_created?: number
          companies_checked?: number
          created_at?: string
          duplicates?: number
          error?: string | null
          filtered?: number
          finished_at?: string | null
          id?: number
          lead_card_id?: number | null
          requested_by?: string | null
          search_template_id?: number
          search_template_version_id?: number
          started_at?: string | null
          status?: string
          summary?: string | null
          via_agent?: boolean
          watch_list_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "search_sessions_lead_card_fk"
            columns: ["lead_card_id"]
            isOneToOne: false
            referencedRelation: "lead_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_sessions_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_sessions_search_template_id_fkey"
            columns: ["search_template_id"]
            isOneToOne: false
            referencedRelation: "search_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_sessions_search_template_version_id_fkey"
            columns: ["search_template_version_id"]
            isOneToOne: false
            referencedRelation: "search_template_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_sessions_watch_list_id_fkey"
            columns: ["watch_list_id"]
            isOneToOne: false
            referencedRelation: "watch_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      search_template_versions: {
        Row: {
          accept_rule: string
          change_note: string
          created_at: string
          created_by: string | null
          employees_max: number | null
          employees_min: number | null
          exclusions: NonNullable<Json>
          extra_needs: NonNullable<Json>
          extra_sectors: NonNullable<Json>
          false_positives: NonNullable<Json>
          id: number
          instructions: string
          need_types: NonNullable<Json>
          proposed_service: string
          revenue_floor_usd: number | null
          revenue_max_usd: number | null
          revenue_min_usd: number | null
          search_template_id: number
          search_terms: NonNullable<Json>
          sectors: NonNullable<Json>
          service_codes: NonNullable<Json>
          target_countries: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          accept_rule: string
          change_note: string
          created_at?: string
          created_by?: string | null
          employees_max?: number | null
          employees_min?: number | null
          exclusions?: NonNullable<Json>
          extra_needs?: NonNullable<Json>
          extra_sectors?: NonNullable<Json>
          false_positives: NonNullable<Json>
          id?: number
          instructions?: string
          need_types: NonNullable<Json>
          proposed_service: string
          revenue_floor_usd?: number | null
          revenue_max_usd?: number | null
          revenue_min_usd?: number | null
          search_template_id: number
          search_terms?: NonNullable<Json>
          sectors?: NonNullable<Json>
          service_codes?: NonNullable<Json>
          target_countries: NonNullable<Json>
          version: number
        }
        Update: {
          accept_rule?: string
          change_note?: string
          created_at?: string
          created_by?: string | null
          employees_max?: number | null
          employees_min?: number | null
          exclusions?: NonNullable<Json>
          extra_needs?: NonNullable<Json>
          extra_sectors?: NonNullable<Json>
          false_positives?: NonNullable<Json>
          id?: number
          instructions?: string
          need_types?: NonNullable<Json>
          proposed_service?: string
          revenue_floor_usd?: number | null
          revenue_max_usd?: number | null
          revenue_min_usd?: number | null
          search_template_id?: number
          search_terms?: NonNullable<Json>
          sectors?: NonNullable<Json>
          service_codes?: NonNullable<Json>
          target_countries?: NonNullable<Json>
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "search_template_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_template_versions_search_template_id_fkey"
            columns: ["search_template_id"]
            isOneToOne: false
            referencedRelation: "search_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      search_templates: {
        Row: {
          code: string
          created_at: string
          current_version_id: number | null
          default_batch: number
          default_deal_model: string | null
          default_workflow_id: number | null
          freshness_days: number
          id: number
          name: string
          owner_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          current_version_id?: number | null
          default_batch?: number
          default_deal_model?: string | null
          default_workflow_id?: number | null
          freshness_days?: number
          id?: number
          name: string
          owner_id?: string | null
          status?: string
        }
        Update: {
          code?: string
          created_at?: string
          current_version_id?: number | null
          default_batch?: number
          default_deal_model?: string | null
          default_workflow_id?: number | null
          freshness_days?: number
          id?: number
          name?: string
          owner_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_templates_current_version_fk"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "search_template_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_templates_default_workflow_id_fkey"
            columns: ["default_workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_templates_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      shepha_exclusions: {
        Row: {
          domain: string | null
          id: number
          imported_at: string
          imported_by: string | null
          name: string
          name_key: string
          note: string | null
          registry_number: string | null
        }
        ComputedFields: never
        Insert: {
          domain?: string | null
          id?: number
          imported_at?: string
          imported_by?: string | null
          name: string
          name_key: string
          note?: string | null
          registry_number?: string | null
        }
        Update: {
          domain?: string | null
          id?: number
          imported_at?: string
          imported_by?: string | null
          name?: string
          name_key?: string
          note?: string | null
          registry_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shepha_exclusions_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      skipped_companies: {
        Row: {
          company_name: string
          created_at: string
          detail: string | null
          id: number
          reason: string
          search_session_id: number
          source_url: string | null
          via_agent: boolean
          website: string | null
        }
        ComputedFields: never
        Insert: {
          company_name: string
          created_at?: string
          detail?: string | null
          id?: number
          reason: string
          search_session_id: number
          source_url?: string | null
          via_agent?: boolean
          website?: string | null
        }
        Update: {
          company_name?: string
          created_at?: string
          detail?: string | null
          id?: number
          reason?: string
          search_session_id?: number
          source_url?: string | null
          via_agent?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "skipped_companies_search_session_id_fkey"
            columns: ["search_session_id"]
            isOneToOne: false
            referencedRelation: "search_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      suggested_contacts: {
        Row: {
          company_id: number
          contact_id: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          dismiss_reason: string | null
          email: string | null
          full_name: string
          id: number
          job_title: string
          lead_card_id: number
          linkedin_url: string | null
          name_key: string
          quote: string
          source_id: number
          status: string
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          company_id: number
          contact_id?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          dismiss_reason?: string | null
          email?: string | null
          full_name: string
          id?: number
          job_title: string
          lead_card_id: number
          linkedin_url?: string | null
          name_key: string
          quote: string
          source_id: number
          status?: string
          via_agent?: boolean
        }
        Update: {
          company_id?: number
          contact_id?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          dismiss_reason?: string | null
          email?: string | null
          full_name?: string
          id?: number
          job_title?: string
          lead_card_id?: number
          linkedin_url?: string | null
          name_key?: string
          quote?: string
          source_id?: number
          status?: string
          via_agent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "suggested_contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggested_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggested_contacts_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggested_contacts_lead_card_id_fkey"
            columns: ["lead_card_id"]
            isOneToOne: false
            referencedRelation: "lead_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggested_contacts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee: string
          company_id: number | null
          created_at: string
          description: string
          done: boolean
          due_date: string | null
          id: number
          is_client_commitment: boolean
          meeting_id: number | null
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          assignee: string
          company_id?: number | null
          created_at?: string
          description: string
          done?: boolean
          due_date?: string | null
          id?: number
          is_client_commitment?: boolean
          meeting_id?: number | null
          via_agent?: boolean
        }
        Update: {
          assignee?: string
          company_id?: number | null
          created_at?: string
          description?: string
          done?: boolean
          due_date?: string | null
          id?: number
          is_client_commitment?: boolean
          meeting_id?: number | null
          via_agent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "tasks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_list_checks: {
        Row: {
          entry_id: number
          last_checked_at: string
          last_session_id: number | null
          search_template_id: number
        }
        ComputedFields: never
        Insert: {
          entry_id: number
          last_checked_at: string
          last_session_id?: number | null
          search_template_id: number
        }
        Update: {
          entry_id?: number
          last_checked_at?: string
          last_session_id?: number | null
          search_template_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "watch_list_checks_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "watch_list_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_list_checks_last_session_id_fkey"
            columns: ["last_session_id"]
            isOneToOne: false
            referencedRelation: "search_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_list_checks_search_template_id_fkey"
            columns: ["search_template_id"]
            isOneToOne: false
            referencedRelation: "search_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_list_entries: {
        Row: {
          card_data: Json | null
          country: string | null
          created_at: string
          domain: string | null
          id: number
          lead_card_id: number | null
          name: string
          name_key: string
          notes: string | null
          watch_list_id: number
          website: string | null
        }
        ComputedFields: never
        Insert: {
          card_data?: Json | null
          country?: string | null
          created_at?: string
          domain?: string | null
          id?: number
          lead_card_id?: number | null
          name: string
          name_key: string
          notes?: string | null
          watch_list_id: number
          website?: string | null
        }
        Update: {
          card_data?: Json | null
          country?: string | null
          created_at?: string
          domain?: string | null
          id?: number
          lead_card_id?: number | null
          name?: string
          name_key?: string
          notes?: string | null
          watch_list_id?: number
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "watch_list_entries_lead_card_id_fkey"
            columns: ["lead_card_id"]
            isOneToOne: false
            referencedRelation: "lead_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_list_entries_watch_list_id_fkey"
            columns: ["watch_list_id"]
            isOneToOne: false
            referencedRelation: "watch_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_lists: {
        Row: {
          created_at: string
          created_by: string | null
          id: number
          name: string
          source_note: string | null
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: number
          name: string
          source_note?: string | null
          source_url?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: number
          name?: string
          source_note?: string | null
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "watch_lists_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      workflows: {
        Row: {
          active: boolean
          id: number
          name_en: string
          name_he: string
          stages: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: number
          name_en: string
          name_he: string
          stages: NonNullable<Json>
        }
        Update: {
          active?: boolean
          id?: number
          name_en?: string
          name_he?: string
          stages?: NonNullable<Json>
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_contact_role: {
        Args: { p_contact_id: number; p_source: string }
        Returns: {
          company_id: number | null
          country: string | null
          created_at: string
          department: string
          email: string | null
          full_name: string
          id: number
          job_title: string | null
          linkedin_url: string | null
          opted_out_at: string | null
          phone: string | null
          preferred_channel: string | null
          preferred_language: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          verified_source: string | null
          whatsapp_consent: boolean
        }
        SetofOptions: {
          from: "*"
          to: "contacts"
          isOneToOne: true
          isSetofReturn: false
        }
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
