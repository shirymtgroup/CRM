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
          company_id: number
          contact_id: number | null
          created_at: string
          direction: string
          id: number
          lead_id: number | null
          occurred_at: string
          summary: string
          user_id: string | null
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          channel: string
          company_id: number
          contact_id?: number | null
          created_at?: string
          direction: string
          id?: number
          lead_id?: number | null
          occurred_at: string
          summary: string
          user_id?: string | null
          via_agent?: boolean
        }
        Update: {
          channel?: string
          company_id?: number
          contact_id?: number | null
          created_at?: string
          direction?: string
          id?: number
          lead_id?: number | null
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
            foreignKeyName: "activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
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
      call_preps: {
        Row: {
          company_id: number
          created_at: string
          id: number
          lead_id: number | null
          meeting_id: number | null
          state: NonNullable<Json>
          summarised_at: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: number
          created_at?: string
          id?: number
          lead_id?: number | null
          meeting_id?: number | null
          state?: NonNullable<Json>
          summarised_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: number
          created_at?: string
          id?: number
          lead_id?: number | null
          meeting_id?: number | null
          state?: NonNullable<Json>
          summarised_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_preps_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_preps_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_preps_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_preps_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      call_tools: {
        Row: {
          created_at: string
          file_name: string
          html: string
          id: number
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          html: string
          id?: number
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          html?: string
          id?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_tools_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          brief: NonNullable<Json>
          business_unit: string | null
          contact_page_url: string | null
          country: string
          created_at: string
          customer_markets: NonNullable<Json>
          customer_types: NonNullable<Json>
          description: string | null
          employees_as_of: string | null
          employees_max: number | null
          employees_min: number | null
          export_proof: string | null
          general_email: string | null
          general_phone: string | null
          id: number
          incorporation_country: string | null
          industry: string
          is_client: boolean
          israel_connection: string | null
          kind: string
          linkedin_page_url: string | null
          markets: NonNullable<Json>
          model_primary: string | null
          model_secondary: string | null
          name: string
          name_keys: string[]
          notes: string | null
          origin: string
          original_disqualification: string | null
          other_names: string[]
          outreach_owner_id: string | null
          ownership: string | null
          parent_company: string | null
          reapproach: string | null
          registry_number: string | null
          revenue_basis: string | null
          revenue_fiscal_year: number | null
          revenue_original: string | null
          revenue_usd_max: number | null
          revenue_usd_min: number | null
          routes_source_url: string | null
          search_template_codes: string[]
          sector: string | null
          subsector: string | null
          updated_at: string
          via_agent: boolean
          website: string | null
        }
        ComputedFields: never
        Insert: {
          brief?: NonNullable<Json>
          business_unit?: string | null
          contact_page_url?: string | null
          country?: string
          created_at?: string
          customer_markets?: NonNullable<Json>
          customer_types?: NonNullable<Json>
          description?: string | null
          employees_as_of?: string | null
          employees_max?: number | null
          employees_min?: number | null
          export_proof?: string | null
          general_email?: string | null
          general_phone?: string | null
          id?: number
          incorporation_country?: string | null
          industry: string
          is_client?: boolean
          israel_connection?: string | null
          kind?: string
          linkedin_page_url?: string | null
          markets?: NonNullable<Json>
          model_primary?: string | null
          model_secondary?: string | null
          name: string
          name_keys?: string[]
          notes?: string | null
          origin?: string
          original_disqualification?: string | null
          other_names?: string[]
          outreach_owner_id?: string | null
          ownership?: string | null
          parent_company?: string | null
          reapproach?: string | null
          registry_number?: string | null
          revenue_basis?: string | null
          revenue_fiscal_year?: number | null
          revenue_original?: string | null
          revenue_usd_max?: number | null
          revenue_usd_min?: number | null
          routes_source_url?: string | null
          search_template_codes?: string[]
          sector?: string | null
          subsector?: string | null
          updated_at?: string
          via_agent?: boolean
          website?: string | null
        }
        Update: {
          brief?: NonNullable<Json>
          business_unit?: string | null
          contact_page_url?: string | null
          country?: string
          created_at?: string
          customer_markets?: NonNullable<Json>
          customer_types?: NonNullable<Json>
          description?: string | null
          employees_as_of?: string | null
          employees_max?: number | null
          employees_min?: number | null
          export_proof?: string | null
          general_email?: string | null
          general_phone?: string | null
          id?: number
          incorporation_country?: string | null
          industry?: string
          is_client?: boolean
          israel_connection?: string | null
          kind?: string
          linkedin_page_url?: string | null
          markets?: NonNullable<Json>
          model_primary?: string | null
          model_secondary?: string | null
          name?: string
          name_keys?: string[]
          notes?: string | null
          origin?: string
          original_disqualification?: string | null
          other_names?: string[]
          outreach_owner_id?: string | null
          ownership?: string | null
          parent_company?: string | null
          reapproach?: string | null
          registry_number?: string | null
          revenue_basis?: string | null
          revenue_fiscal_year?: number | null
          revenue_original?: string | null
          revenue_usd_max?: number | null
          revenue_usd_min?: number | null
          routes_source_url?: string | null
          search_template_codes?: string[]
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
      contacts: {
        Row: {
          company_id: number | null
          country: string | null
          created_at: string
          department: string | null
          dismiss_reason: string | null
          email: string | null
          full_name: string
          id: number
          job_title: string | null
          lead_id: number | null
          linkedin_url: string | null
          opted_out_at: string | null
          phone: string | null
          preferred_channel: string | null
          preferred_language: string
          source_id: number | null
          source_quote: string | null
          status: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          verified_source: string | null
          via_agent: boolean
          whatsapp_consent: boolean
        }
        ComputedFields: never
        Insert: {
          company_id?: number | null
          country?: string | null
          created_at?: string
          department?: string | null
          dismiss_reason?: string | null
          email?: string | null
          full_name: string
          id?: number
          job_title?: string | null
          lead_id?: number | null
          linkedin_url?: string | null
          opted_out_at?: string | null
          phone?: string | null
          preferred_channel?: string | null
          preferred_language?: string
          source_id?: number | null
          source_quote?: string | null
          status?: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
          verified_source?: string | null
          via_agent?: boolean
          whatsapp_consent?: boolean
        }
        Update: {
          company_id?: number | null
          country?: string | null
          created_at?: string
          department?: string | null
          dismiss_reason?: string | null
          email?: string | null
          full_name?: string
          id?: number
          job_title?: string | null
          lead_id?: number | null
          linkedin_url?: string | null
          opted_out_at?: string | null
          phone?: string | null
          preferred_channel?: string | null
          preferred_language?: string
          source_id?: number | null
          source_quote?: string | null
          status?: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
          verified_source?: string | null
          via_agent?: boolean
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
            foreignKeyName: "contacts_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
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
      drafts: {
        Row: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
          id?: number
          kind: string
          language: string
          lead_id?: number | null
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
          id?: number
          kind?: string
          language?: string
          lead_id?: number | null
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
            foreignKeyName: "drafts_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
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
      exclusions: {
        Row: {
          category: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          created_by: string | null
          domain: string | null
          id: number
          kind: string
          name: string | null
          name_key: string | null
          reason: string | null
          registry_number: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          created_by?: string | null
          domain?: string | null
          id?: number
          kind: string
          name?: string | null
          name_key?: string | null
          reason?: string | null
          registry_number?: string | null
          value?: string | null
        }
        Update: {
          category?: string | null
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          created_by?: string | null
          domain?: string | null
          id?: number
          kind?: string
          name?: string | null
          name_key?: string | null
          reason?: string | null
          registry_number?: string | null
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exclusions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exclusions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exclusions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
          actual_revenue_usd?: number
          approach_step?: string | null
          business_need: string
          close_note?: string | null
          close_reason?: string | null
          closed_at?: string | null
          company_id: number
          created_at?: string
          deal_model?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          decision_reason?: string | null
          defer_until?: string | null
          evidence_check?: string
          evidence_date?: string | null
          evidence_quote?: string | null
          evidence_source_id?: number | null
          expected_value_usd?: number
          flags?: NonNullable<Json>
          id?: number
          last_activity_at?: string | null
          need_type: string
          opened_at?: string | null
          origin?: string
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
          stage?: string | null
          stage_changed_at?: string | null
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
          actual_revenue_usd?: number
          approach_step?: string | null
          business_need?: string
          close_note?: string | null
          close_reason?: string | null
          closed_at?: string | null
          company_id?: number
          created_at?: string
          deal_model?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          decision_reason?: string | null
          defer_until?: string | null
          evidence_check?: string
          evidence_date?: string | null
          evidence_quote?: string | null
          evidence_source_id?: number | null
          expected_value_usd?: number
          flags?: NonNullable<Json>
          id?: number
          last_activity_at?: string | null
          need_type?: string
          opened_at?: string | null
          origin?: string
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
          stage?: string | null
          stage_changed_at?: string | null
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
            foreignKeyName: "leads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_evidence_source_id_fkey"
            columns: ["evidence_source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_search_session_id_fkey"
            columns: ["search_session_id"]
            isOneToOne: false
            referencedRelation: "search_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_search_template_id_fkey"
            columns: ["search_template_id"]
            isOneToOne: false
            referencedRelation: "search_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_search_template_version_id_fkey"
            columns: ["search_template_version_id"]
            isOneToOne: false
            referencedRelation: "search_template_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          attendee_contact_ids: number[]
          attendee_person_ids: string[]
          attendees: string | null
          cancel_reason: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          decisions: string | null
          duration_minutes: number
          id: number
          kind: string | null
          lead_id: number | null
          location: string | null
          organizer_id: string | null
          scheduled_at: string
          status: string
          summary: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          attendee_contact_ids?: number[]
          attendee_person_ids?: string[]
          attendees?: string | null
          cancel_reason?: string | null
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          decisions?: string | null
          duration_minutes?: number
          id?: number
          kind?: string | null
          lead_id?: number | null
          location?: string | null
          organizer_id?: string | null
          scheduled_at: string
          status?: string
          summary?: string | null
          title: string
        }
        Update: {
          attendee_contact_ids?: number[]
          attendee_person_ids?: string[]
          attendees?: string | null
          cancel_reason?: string | null
          company_id?: number | null
          contact_id?: number | null
          created_at?: string
          decisions?: string | null
          duration_minutes?: number
          id?: number
          kind?: string | null
          lead_id?: number | null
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
            foreignKeyName: "meetings_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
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
          lead_id: number | null
          requested_by: string | null
          search_template_id: number
          search_template_version_id: number
          skipped: NonNullable<Json>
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
          lead_id?: number | null
          requested_by?: string | null
          search_template_id: number
          search_template_version_id: number
          skipped?: NonNullable<Json>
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
          lead_id?: number | null
          requested_by?: string | null
          search_template_id?: number
          search_template_version_id?: number
          skipped?: NonNullable<Json>
          started_at?: string | null
          status?: string
          summary?: string | null
          via_agent?: boolean
          watch_list_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "search_sessions_lead_fk"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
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
      tasks: {
        Row: {
          assignee_id: string
          company_id: number | null
          created_at: string
          description: string
          done: boolean
          due_date: string | null
          id: number
          is_client_commitment: boolean
          lead_id: number | null
          meeting_id: number | null
          via_agent: boolean
        }
        ComputedFields: never
        Insert: {
          assignee_id: string
          company_id?: number | null
          created_at?: string
          description: string
          done?: boolean
          due_date?: string | null
          id?: number
          is_client_commitment?: boolean
          lead_id?: number | null
          meeting_id?: number | null
          via_agent?: boolean
        }
        Update: {
          assignee_id?: string
          company_id?: number | null
          created_at?: string
          description?: string
          done?: boolean
          due_date?: string | null
          id?: number
          is_client_commitment?: boolean
          lead_id?: number | null
          meeting_id?: number | null
          via_agent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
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
      watch_list_entries: {
        Row: {
          card_data: Json | null
          checks: NonNullable<Json>
          country: string | null
          created_at: string
          domain: string | null
          id: number
          lead_id: number | null
          name: string
          name_key: string
          notes: string | null
          watch_list_id: number
          website: string | null
        }
        ComputedFields: never
        Insert: {
          card_data?: Json | null
          checks?: NonNullable<Json>
          country?: string | null
          created_at?: string
          domain?: string | null
          id?: number
          lead_id?: number | null
          name: string
          name_key: string
          notes?: string | null
          watch_list_id: number
          website?: string | null
        }
        Update: {
          card_data?: Json | null
          checks?: NonNullable<Json>
          country?: string | null
          created_at?: string
          domain?: string | null
          id?: number
          lead_id?: number | null
          name?: string
          name_key?: string
          notes?: string | null
          watch_list_id?: number
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "watch_list_entries_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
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
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_do_not_contact: {
        Args: {
          p_contact_id?: number
          p_kind: string
          p_reason?: string
          p_value: string
        }
        Returns: {
          category: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          created_by: string | null
          domain: string | null
          id: number
          kind: string
          name: string | null
          name_key: string | null
          reason: string | null
          registry_number: string | null
          value: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exclusions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_note: {
        Args: {
          p_company_id: number
          p_contact_id?: number
          p_lead_id?: number
          p_summary: string
        }
        Returns: {
          channel: string
          company_id: number
          contact_id: number | null
          created_at: string
          direction: string
          id: number
          lead_id: number | null
          occurred_at: string
          summary: string
          user_id: string | null
          via_agent: boolean
        }
        SetofOptions: {
          from: "*"
          to: "activities"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_watch_list_rows: {
        Args: { p_rows: Json; p_watch_list_id: number }
        Returns: Json
      }
      agent_save_search_template: {
        Args: {
          p_change_note?: string
          p_changes?: Json
          p_owner_id?: string
          p_template_id: number
        }
        Returns: {
          code: string
          created_at: string
          current_version_id: number | null
          default_batch: number
          default_deal_model: string | null
          freshness_days: number
          id: number
          name: string
          owner_id: string | null
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "search_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_and_mark_draft_sent: {
        Args: { p_draft_id: number }
        Returns: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
        SetofOptions: {
          from: "*"
          to: "drafts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_draft: {
        Args: { p_draft_id: number; p_note?: string }
        Returns: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
        SetofOptions: {
          from: "*"
          to: "drafts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assign_lead: {
        Args: { p_lead_id: number; p_owner_id: string }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cancel_meeting: {
        Args: { p_meeting_id: number; p_reason?: string }
        Returns: {
          attendee_contact_ids: number[]
          attendee_person_ids: string[]
          attendees: string | null
          cancel_reason: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          decisions: string | null
          duration_minutes: number
          id: number
          kind: string | null
          lead_id: number | null
          location: string | null
          organizer_id: string | null
          scheduled_at: string
          status: string
          summary: string | null
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      change_meeting: {
        Args: {
          p_contact_ids?: number[]
          p_duration_minutes?: number
          p_kind?: string
          p_location?: string
          p_meeting_id: number
          p_person_ids?: string[]
          p_scheduled_at?: string
          p_title?: string
        }
        Returns: {
          attendee_contact_ids: number[]
          attendee_person_ids: string[]
          attendees: string | null
          cancel_reason: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          decisions: string | null
          duration_minutes: number
          id: number
          kind: string | null
          lead_id: number | null
          location: string | null
          organizer_id: string | null
          scheduled_at: string
          status: string
          summary: string | null
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      check_company: {
        Args: {
          p_country?: string
          p_name: string
          p_registry?: string
          p_website?: string
        }
        Returns: Json
      }
      check_contact_role: {
        Args: { p_contact_id: number; p_source: string }
        Returns: {
          company_id: number | null
          country: string | null
          created_at: string
          department: string | null
          dismiss_reason: string | null
          email: string | null
          full_name: string
          id: number
          job_title: string | null
          lead_id: number | null
          linkedin_url: string | null
          opted_out_at: string | null
          phone: string | null
          preferred_channel: string | null
          preferred_language: string
          source_id: number | null
          source_quote: string | null
          status: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          verified_source: string | null
          via_agent: boolean
          whatsapp_consent: boolean
        }
        SetofOptions: {
          from: "*"
          to: "contacts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      close_lead: {
        Args: {
          p_dont_suggest?: boolean
          p_lead_id: number
          p_note?: string
          p_outcome: string
          p_reason?: string
        }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      complete_meeting: {
        Args: {
          p_decisions?: string
          p_meeting_id: number
          p_stage?: string
          p_summary: string
          p_tasks?: Json
        }
        Returns: {
          attendee_contact_ids: number[]
          attendee_person_ids: string[]
          attendees: string | null
          cancel_reason: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          decisions: string | null
          duration_minutes: number
          id: number
          kind: string | null
          lead_id: number | null
          location: string | null
          organizer_id: string | null
          scheduled_at: string
          status: string
          summary: string | null
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      complete_tasks: { Args: { p_ids: number[] }; Returns: number }
      create_draft: {
        Args: { p_draft: Json }
        Returns: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
        SetofOptions: {
          from: "*"
          to: "drafts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_task: {
        Args: {
          p_assignee_id?: string
          p_company_id?: number
          p_description: string
          p_due_date?: string
          p_lead_id?: number
        }
        Returns: {
          assignee_id: string
          company_id: number | null
          created_at: string
          description: string
          done: boolean
          due_date: string | null
          id: number
          is_client_commitment: boolean
          lead_id: number | null
          meeting_id: number | null
          via_agent: boolean
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decide_lead: {
        Args: {
          p_decision: string
          p_defer_until?: string
          p_lead_id: number
          p_note?: string
          p_reason?: string
        }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      exclude_company: {
        Args: {
          p_category?: string
          p_company_id?: number
          p_name: string
          p_reason?: string
          p_website?: string
        }
        Returns: {
          category: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          created_by: string | null
          domain: string | null
          id: number
          kind: string
          name: string | null
          name_key: string | null
          reason: string | null
          registry_number: string | null
          value: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exclusions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finish_search_session: {
        Args: {
          p_error?: string
          p_session_id: number
          p_status: string
          p_summary?: string
        }
        Returns: {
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
          lead_id: number | null
          requested_by: string | null
          search_template_id: number
          search_template_version_id: number
          skipped: NonNullable<Json>
          started_at: string | null
          status: string
          summary: string | null
          via_agent: boolean
          watch_list_id: number | null
        }
        SetofOptions: {
          from: "*"
          to: "search_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      first_approach_options: {
        Args: { p_lead_id: number }
        Returns: {
          blockers: string[]
          channel: string
          contact_id: number
          full_name: string
          job_title: string
          recipient_country: string
        }[]
      }
      followups_due: {
        Args: { p_owner_id?: string }
        Returns: {
          blockers: string[]
          channel: string
          company_id: number
          company_name: string
          contact_id: number
          contact_name: string
          due_at: string
          first_approach_id: number
          last_sent_at: string
          lead_id: number
          lead_owner_id: string
          max: number
          number: number
        }[]
      }
      import_watch_list: {
        Args: {
          p_name: string
          p_rows: Json
          p_source_note: string
          p_source_url: string
        }
        Returns: Json
      }
      log_sent_message: {
        Args: { p_contact_id: number; p_sent_at?: string }
        Returns: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
        SetofOptions: {
          from: "*"
          to: "drafts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mark_draft_sent: {
        Args: { p_draft_id: number; p_sent_at?: string }
        Returns: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
        SetofOptions: {
          from: "*"
          to: "drafts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mark_watch_list_checked: {
        Args: { p_entry_ids: number[]; p_session_id: number }
        Returns: number
      }
      next_watch_list_entries: {
        Args: { p_limit?: number; p_session_id: number }
        Returns: {
          country: string
          domain: string
          entry_id: number
          last_checked_at: string
          name: string
          notes: string
          website: string
        }[]
      }
      open_lead_for_review: {
        Args: { p_lead_id: number }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      opt_out_contact: {
        Args: { p_contact_id: number; p_reason: string }
        Returns: {
          company_id: number | null
          country: string | null
          created_at: string
          department: string | null
          dismiss_reason: string | null
          email: string | null
          full_name: string
          id: number
          job_title: string | null
          lead_id: number | null
          linkedin_url: string | null
          opted_out_at: string | null
          phone: string | null
          preferred_channel: string | null
          preferred_language: string
          source_id: number | null
          source_quote: string | null
          status: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          verified_source: string | null
          via_agent: boolean
          whatsapp_consent: boolean
        }
        SetofOptions: {
          from: "*"
          to: "contacts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      outreach_queue: {
        Args: { p_limit?: number; p_statuses?: string[] }
        Returns: {
          blockers: string[]
          channel: string
          company_id: number
          company_name: string
          contact_id: number
          contact_job_title: string
          contact_name: string
          content: string
          created_at: string
          created_by: string
          created_by_name: string
          draft_id: number
          edited: boolean
          kind: string
          language: string
          lead_id: number
          lead_owner_id: string
          lead_owner_name: string
          lead_status: string
          lead_title: string
          original_content: string
          recipient_country: string
          recipient_email: string
          recipient_linkedin: string
          recipient_phone: string
          review_note: string
          reviewed_at: string
          reviewed_by: string
          sent_at: string
          sent_by: string
          status: string
          subject: string
          via_agent: boolean
        }[]
      }
      outreach_report: {
        Args: { p_from?: string; p_kind?: string; p_to?: string }
        Returns: {
          approached: number
          close_reasons: Json
          drafts_rejected: number
          drafts_waiting: number
          first_approaches_sent: number
          followups_sent: number
          meetings: number
          messages_sent: number
          negative: number
          no_answer: number
          owner_id: string
          owner_name: string
          positive: number
          replied: number
          response_rate: number
          search_template_id: number
          sent_email: number
          sent_linkedin: number
          sent_whatsapp: number
          template_code: string
          waiting: number
          won: number
        }[]
      }
      outreach_settings: { Args: Record<PropertyKey, never>; Returns: Json }
      record_lead_reply: {
        Args: { p_lead_id: number; p_replied_at?: string }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_skipped_company: {
        Args: {
          p_company_name: string
          p_detail?: string
          p_reason: string
          p_session_id: number
          p_source_url?: string
          p_website?: string
        }
        Returns: Json
      }
      reject_draft: {
        Args: { p_draft_id: number; p_note: string }
        Returns: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
        SetofOptions: {
          from: "*"
          to: "drafts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_do_not_contact: {
        Args: { p_id: number }
        Returns: {
          category: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          created_by: string | null
          domain: string | null
          id: number
          kind: string
          name: string | null
          name_key: string | null
          reason: string | null
          registry_number: string | null
          value: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exclusions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_exclusion: {
        Args: { p_id: number }
        Returns: {
          category: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          created_by: string | null
          domain: string | null
          id: number
          kind: string
          name: string | null
          name_key: string | null
          reason: string | null
          registry_number: string | null
          value: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exclusions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reopen_lead: {
        Args: { p_lead_id: number }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      replace_shepha_list: { Args: { p_rows: Json }; Returns: number }
      research_metrics: {
        Args: { p_from?: string; p_to?: string }
        Returns: {
          acceptance_rate: number
          accepted: number
          avg_review_seconds: number
          candidates_found: number
          code: string
          companies_checked: number
          contacts_decided: number
          contacts_wrong: number
          deferred: number
          duplicates: number
          filtered: number
          leads_created: number
          median_review_seconds: number
          name: string
          owner_id: string
          pending: number
          reject_reasons: Json
          rejected: number
          review_by_version: Json
          reviewed: number
          search_template_id: number
          sessions: number
          skip_reasons: Json
          verify: number
          wrong_market: number
        }[]
      }
      save_company_brief: { Args: { p_brief: Json; p_company_id: number }; Returns: Json }
      save_message_template: {
        Args: {
          p_body: string
          p_kind: string
          p_language: string
          p_name: string
          p_subject: string
        }
        Returns: {
          body: string
          id: number
          kind: string
          language: string
          name: string
          subject: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "message_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_outreach_settings: { Args: { p_settings: Json }; Returns: Json }
      save_search_template: {
        Args: {
          p_change_note?: string
          p_criteria?: Json
          p_template?: Json
          p_template_id: number
        }
        Returns: {
          code: string
          created_at: string
          current_version_id: number | null
          default_batch: number
          default_deal_model: string | null
          freshness_days: number
          id: number
          name: string
          owner_id: string | null
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "search_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      schedule_meeting: {
        Args: {
          p_company_id?: number
          p_contact_ids?: number[]
          p_duration_minutes?: number
          p_kind?: string
          p_lead_id?: number
          p_location?: string
          p_person_ids?: string[]
          p_scheduled_at: string
          p_title: string
        }
        Returns: {
          attendee_contact_ids: number[]
          attendee_person_ids: string[]
          attendees: string | null
          cancel_reason: string | null
          company_id: number | null
          contact_id: number | null
          created_at: string
          decisions: string | null
          duration_minutes: number
          id: number
          kind: string | null
          lead_id: number | null
          location: string | null
          organizer_id: string | null
          scheduled_at: string
          status: string
          summary: string | null
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_watch_list_entries_to_review: {
        Args: {
          p_entry_ids: number[]
          p_template_id?: number
          p_watch_list_id: number
        }
        Returns: Json
      }
      set_lead_step: {
        Args: { p_lead_id: number; p_note?: string; p_step: string }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_search_template_status: {
        Args: { p_status: string; p_template_id: number }
        Returns: {
          code: string
          created_at: string
          current_version_id: number | null
          default_batch: number
          default_deal_model: string | null
          freshness_days: number
          id: number
          name: string
          owner_id: string | null
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "search_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_tracker_status: {
        Args: { p_company_id: number; p_note?: string; p_status: string }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_trigger_live: {
        Args: { p_lead_id: number; p_live: boolean }
        Returns: {
          actual_revenue_usd: number
          approach_step: string | null
          business_need: string
          close_note: string | null
          close_reason: string | null
          closed_at: string | null
          company_id: number
          created_at: string
          deal_model: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          decision_reason: string | null
          defer_until: string | null
          evidence_check: string
          evidence_date: string | null
          evidence_quote: string | null
          evidence_source_id: number | null
          expected_value_usd: number
          flags: NonNullable<Json>
          id: number
          last_activity_at: string | null
          need_type: string
          opened_at: string | null
          origin: string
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
          stage: string | null
          stage_changed_at: string | null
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
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_search_session: {
        Args: {
          p_batch_size: number
          p_lead_id?: number
          p_template_id: number
          p_watch_list_id?: number
        }
        Returns: Json
      }
      submit_lead: {
        Args: { p_lead: Json; p_session_id: number }
        Returns: Json
      }
      suggest_contact: {
        Args: { p_contact: Json }
        Returns: {
          company_id: number | null
          country: string | null
          created_at: string
          department: string | null
          dismiss_reason: string | null
          email: string | null
          full_name: string
          id: number
          job_title: string | null
          lead_id: number | null
          linkedin_url: string | null
          opted_out_at: string | null
          phone: string | null
          preferred_channel: string | null
          preferred_language: string
          source_id: number | null
          source_quote: string | null
          status: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          verified_source: string | null
          via_agent: boolean
          whatsapp_consent: boolean
        }
        SetofOptions: {
          from: "*"
          to: "contacts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_draft: {
        Args: { p_content?: string; p_draft_id: number; p_subject?: string }
        Returns: {
          channel: string
          company_id: number | null
          contact_id: number | null
          content: string
          created_at: string
          created_by: string
          id: number
          kind: string
          language: string
          lead_id: number | null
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
        SetofOptions: {
          from: "*"
          to: "drafts"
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
