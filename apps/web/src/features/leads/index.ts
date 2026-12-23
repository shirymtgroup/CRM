export {
  CLOSE_NOTE_MAX, EVIDENCE_COLUMNS, assignLead, closeLead, createLead, decideLead, fetchLeadsWithEvidence, leadDetailQuery, leadEvidenceQuery, markLeadOpened,
  LEAD_STEPS, OWNED_STEPS, STEP_NOTE_MAX, offeringsQuery, recordLeadReply, reopenLead, setLeadStage, setLeadStep, textList, toLeadEvidence, updateLead,
} from './api.ts';
export type { LeadStep } from './api.ts';
export type {
  CompanyFact, CompanyLead, DealModel, EvidenceCompany, EvidenceSourceRef, Lead, LeadChanges, LeadClosing, LeadDecision, LeadDetail, LeadEvidence,
  LeadInput, NeedType, Offering, RejectReason,
} from './api.ts';
export {
  DECIDABLE_STATUSES, DECISION_NOTE_MAX, DEFER_DEFAULT_DAYS, checkDecision, emptyDraft, isDecidable, needsNote, type AskedDecision,
  type DecisionDraft, type DecisionKind, type DecisionProblem,
} from './decision.ts';
export { leadScore, scoreInputFor, scoredPeople } from './score.ts';
export {
  FACT_FIELDS, closeReasonLabel, dealModelLabel, evidenceCheckLabel, factFieldLabel, flagLabel, leadStatusLabel, needTypeLabel,
  rejectReasonLabel, scoreLevelLabel, scorePartLabel, triggerLabel, verdictLabel,
} from './labels.ts';
export { boardStatusColor, boardStatusLabel } from './boardStatus.ts';
