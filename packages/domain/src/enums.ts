// Lists of allowed values. The CHECK constraints in supabase/migrations must stay in step with these
// (tests/normalize.test.ts compares them with the last definition in the migrations).

export const LANGUAGES = ['he', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

// ---------------------------------------------------------------- leads
// A lead is one record for its whole life: found (or made by hand), decided, worked through three stages, closed.
/** One status for the whole life of a lead. */
export const LEAD_STATUSES = ['needs_review', 'manual_assignment', 'verify', 'deferred', 'rejected', 'open', 'won', 'lost'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
/** Statuses that wait for a person's decision. */
export const AWAITING_REVIEW = ['needs_review', 'manual_assignment'] as const;
/** Statuses of a lead that is still in review (not yet accepted, rejected or deferred). */
export const IN_REVIEW = ['needs_review', 'manual_assignment', 'verify'] as const;
/** Statuses of an accepted lead: it has a stage and a deal model. */
export const ACCEPTED_STATUSES = ['open', 'won', 'lost'] as const;
export const CLOSED_STATUSES = ['won', 'lost'] as const;
export type ClosedStatus = (typeof CLOSED_STATUSES)[number];
/** The hand-set stages of an accepted lead. */
export const LEAD_STAGES = ['approach', 'meeting', 'quote'] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
/** research: found with evidence; manual: made by hand. */
export const LEAD_ORIGINS = ['manual', 'research'] as const;
export const DEAL_MODELS = ['commission', 'brokerage_fee', 'future_orders_pct', 'retainer'] as const;
export const CLOSE_REASONS = ['no_answer', 'not_interested', 'not_relevant', 'other'] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

// ---------------------------------------------------------------- people and activities
/** suggested: found by an agent, not yet confirmed; confirmed: a contact; dismissed: set aside. */
export const CONTACT_STATUSES = ['suggested', 'confirmed', 'dismissed'] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];
export const DEPARTMENTS = ['sales', 'growth', 'asia_desk', 'management', 'other'] as const;
export const PREFERRED_CHANNELS = ['email', 'linkedin', 'phone', 'whatsapp', 'switchboard'] as const;
export const ACTIVITY_CHANNELS = ['phone', 'email', 'linkedin', 'whatsapp', 'meeting', 'note'] as const;
export const ACTIVITY_DIRECTIONS = ['outbound', 'inbound', 'internal'] as const;
export const MEETING_STATUSES = ['scheduled', 'done', 'cancelled'] as const;
/** How a meeting is held (rule R-MEET-12). Meetings made before 24 December 2026 have none. */
export const MEETING_KINDS = ['phone', 'video', 'in_person'] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];

// ---------------------------------------------------------------- drafts (messages a person approves and sends)
export const DRAFT_KINDS = ['first_approach', 'approach_followup'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];
/** Unsolicited contact: the legal gates (cleared countries, opt-out sentence, marking) apply to these. */
export const UNSOLICITED_KINDS = ['first_approach', 'approach_followup'] as const;
export const DRAFT_CHANNELS = ['email', 'linkedin', 'whatsapp'] as const;
export type DraftChannel = (typeof DRAFT_CHANNELS)[number];
export const DRAFT_STATUSES = ['pending', 'approved', 'rejected', 'sent'] as const;
export type DraftStatus = (typeof DRAFT_STATUSES)[number];
/** What an exclusion blocks: a company (no search suggests it again), a SHEPHA entry, or an address not to contact. */
export const EXCLUSION_KINDS = ['company', 'shepha', 'email', 'phone', 'linkedin', 'domain'] as const;
export type ExclusionKind = (typeof EXCLUSION_KINDS)[number];
/** The exclusion kinds that are addresses (the do-not-contact list). */
export const DO_NOT_CONTACT_KINDS = ['email', 'phone', 'linkedin', 'domain'] as const;
/** Business rule: settings may only lower the number of follow-ups per person, never raise it past this. */
export const MAX_FOLLOWUPS_HARD_LIMIT = 3;

// ---------------------------------------------------------------- company classification
export const ISRAEL_CONNECTIONS = ['hq_israel', 'israeli_unit', 'other_connection', 'none', 'unknown'] as const;
/** Only these two are in YMT's primary target group; the others go to review. */
export const ISRAEL_TARGET_CONNECTIONS = ['hq_israel', 'israeli_unit'] as const;
export const BUSINESS_MODELS = ['product_owner', 'contract_producer', 'software_ip', 'distributor_retailer',
  'service_project', 'platform', 'asset_operator', 'other', 'unknown'] as const;
export const SECTORS = ['agri_food', 'industry_manufacturing', 'energy_resources', 'construction_real_estate',
  'consumer_trade', 'tech_comms', 'health_life', 'financial_business', 'transport_logistics', 'education_leisure',
  'defence_dual_use', 'other', 'unknown'] as const;
export const CUSTOMER_TYPES = ['business', 'consumer', 'public_sector'] as const;
export const SIZE_BANDS = ['micro', 'small', 'medium', 'large', 'enterprise', 'unknown', 'spans_multiple'] as const;
export type SizeBand = (typeof SIZE_BANDS)[number];
export const REVENUE_BASES = ['reported', 'estimated'] as const;
export const EXPORT_PROOFS = ['proven', 'none', 'unknown'] as const;
/** A company, or an investment fund (a family office and other investors included). */
export const COMPANY_KINDS = ['company', 'fund'] as const;
export type CompanyKind = (typeof COMPANY_KINDS)[number];
/** The stored text as a kind; anything unknown counts as a company. */
export const companyKindOf = (value: string | null | undefined): CompanyKind => COMPANY_KINDS.find((kind) => kind === value) ?? 'company';
export const COMPANY_ORIGINS = ['manual', 'research'] as const;
export const MARKETS = ['india', 'japan', 'thailand_vietnam', 'china'] as const;
export const MARKET_STATUSES = ['not_active', 'exploring', 'distributor', 'established', 'main_market', 'unknown'] as const;
export const MARKET_FITS = ['fit', 'possible', 'no_fit', 'unknown'] as const;

// ---------------------------------------------------------------- research
export const SEARCH_TEMPLATE_STATUSES = ['active', 'paused'] as const;
export const SEARCH_SESSION_STATUSES = ['open', 'finished', 'failed'] as const;
/** Companies one search session looks for. */
export const MIN_SESSION_BATCH = 10;
export const MAX_SESSION_BATCH = 20;
export const RELATIONSHIP_ROLES = ['client', 'delivery_partner', 'supplier', 'unknown'] as const;
export const NEED_TYPES = ['market_entry_distribution', 'implementation_partner', 'production_jv', 'operating_review',
  'domestic_sales_growth', 'executive_search', 'growth_exit', 'technology_scouting', 'sourcing', 'other'] as const;
export const EVIDENCE_SOURCE_KINDS = ['web', 'job', 'list', 'staff'] as const;
export const EVIDENCE_CHECKS = ['unchecked', 'confirmed', 'not_confirmed', 'not_checkable'] as const;
export const VERDICTS = ['match', 'weak', 'defer', 'no_match'] as const;
export const TRIGGER_KINDS = ['distributor_search', 'mou', 'market_office_or_hire', 'regulatory', 'trade_show', 'delegation',
  'job_posting', 'statement', 'none'] as const;
export type TriggerKind = (typeof TRIGGER_KINDS)[number];
/** Triggers that count only while the page is still live on the day of the review. */
export const LIVE_TRIGGER_KINDS = ['job_posting', 'distributor_search'] as const;
export const SUBSECTOR_FITS = ['priority', 'shepha_sector', 'accepted_model', 'distributor_or_service', 'unknown'] as const;
export type SubsectorFit = (typeof SUBSECTOR_FITS)[number];
export const LEAD_FLAGS = ['outside_preferred_size', 'weak_evidence', 'possible_duplicate', 'below_floor', 'lower_priority',
  'rejected_before'] as const;
export const SKIP_REASONS = ['shepha_exclusion', 'excluded', 'no_israeli_connection', 'no_export', 'already_established',
  'below_floor', 'below_minimum', 'not_a_match', 'stale', 'unverifiable_source', 'invalid_result', 'duplicate', 'other'] as const;
export const DISMISS_REASONS = ['not_relevant', 'wrong_or_outdated'] as const;
export const ORIGINATOR_KINDS = ['agent', 'staff', 'partner', 'referral', 'web'] as const;

export const REVIEW_DECISIONS = ['accept', 'verify', 'defer', 'reject'] as const;
export const REJECT_REASONS = ['duplicate', 'wrong_buyer', 'wrong_market', 'no_current_initiative', 'no_israeli_connection', 'other'] as const;

// ---------------------------------------------------------------- offerings and score
export const OFFERING_LINES = ['IL', 'GL'] as const;
export const OFFERING_STATUSES = ['ready', 'in_build', 'in_review', 'not_offered'] as const;
export type OfferingStatus = (typeof OFFERING_STATUSES)[number];
export const SCORE_TIERS = ['A', 'B', 'C'] as const;
export type ScoreTier = (typeof SCORE_TIERS)[number];
export const SCORE_PARTS = ['subsector', 'trigger', 'decision_maker', 'service', 'evidence'] as const;
export const DECISION_MAKER_LEVELS = ['verified_route', 'route_unverified', 'named_no_route', 'general_route', 'none'] as const;
export type DecisionMakerLevel = (typeof DECISION_MAKER_LEVELS)[number];
export const EVIDENCE_LEVELS = ['two_sources', 'primary_source', 'secondary_only', 'contradicting_or_missing'] as const;
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];
export const SERVICE_FIT_LEVELS = [...OFFERING_STATUSES, 'other_template', 'none'] as const;
export type ServiceFitLevel = (typeof SERVICE_FIT_LEVELS)[number];

// ---------------------------------------------------------------- lead flow
// Where a lead stands, from the find to the close. Derived from the data, never stored.
export const LEAD_FLOW_STEPS = ['review', 'approved', 'message', 'waiting', 'replied', 'meeting', 'quote', 'closed'] as const;
export type LeadFlowStep = (typeof LEAD_FLOW_STEPS)[number];
export const LEAD_FLOW_ACTIONS = ['decide', 'assign', 'pick_contact', 'find_route', 'draft_message', 'send', 'wait', 'check_invite', 'followup',
  'answer', 'schedule', 'meeting_upcoming', 'summarize', 'close', 'done'] as const;
export type LeadFlowAction = (typeof LEAD_FLOW_ACTIONS)[number];
/** Next actions that wait on the owner: the board's "needs you" and the navigation badge. */
export const NEEDS_YOU_ACTIONS = ['decide', 'assign', 'pick_contact', 'find_route', 'draft_message', 'send', 'check_invite', 'followup', 'answer',
  'schedule', 'summarize', 'close'] as const;
