// The bar under the open lead: the four decisions; "Assign an owner" alone while the lead has none (the database
// refuses a decision without one); and for a rejected lead a read-only line, since it cannot be decided again.

import { CircleSlash, Clock, Search } from 'lucide-react';
import { AssignOwner, DecidedBy, DecisionButtons } from '@/features/leads/components/LeadDecision.tsx';
import { rejectReasonLabel, type DecisionKind, type LeadEvidence } from '@/features/leads/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { DecisionBar, Kbd, Notice } from '@/shared/ui/index.ts';

interface ReviewBarProps {
  lead: LeadEvidence;
  people: readonly { id: string; display_name: string }[];
  onDecide: (decision: DecisionKind) => void;
  busy: boolean;
}

export function ReviewBar({ lead, people, onDecide, busy }: ReviewBarProps) {
  const { t } = useI18n();

  if (lead.status === 'rejected') {
    return (
      <div className="sticky bottom-0 mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line bg-sunken px-6 py-3 text-sm text-muted max-md:px-3">
        <CircleSlash aria-hidden="true" size={16} className="shrink-0 text-danger-fg" />
        <b className="font-semibold text-fg">
          {lead.decision_reason ? t('leads.review.rejectedTitle', { reason: rejectReasonLabel(t, lead.decision_reason) }) : t('leads.review.rejectedTitlePlain')}
        </b>
        {lead.decision_note && <span dir="auto" className="min-w-0">{lead.decision_note}</span>}
        <span className="ms-auto text-xs"><DecidedBy lead={lead} /></span>
      </div>
    );
  }

  if (lead.owner_id === null) {
    return (
      <DecisionBar label={t('leads.review.assignTitle')} hint={t('leads.review.assignHelp')}>
        <AssignOwner leadId={lead.id} people={people} className="max-md:w-full" />
      </DecisionBar>
    );
  }

  return (
    <DecisionBar label={t('leads.review.bar')} hint={<><Kbd keys="J" /><Kbd keys="K" />{t('leads.review.hint')}</>}>
      <DecisionButtons onDecide={onDecide} busy={busy} />
    </DecisionBar>
  );
}

/** For a lead decided before (sent to verify, or deferred): what was decided, the note, who and when. */
export function EarlierDecision({ lead }: { lead: LeadEvidence }) {
  const { t } = useI18n();
  const format = useFormat();
  if (lead.status !== 'deferred' && lead.status !== 'verify') return null;
  const title = lead.status === 'deferred' && lead.defer_until
    ? t('leads.review.deferredTitle', { date: format.date(lead.defer_until) })
    : t(lead.status === 'deferred' ? 'leadStatus.deferred' : 'leadStatus.verify');
  return (
    <Notice icon={lead.status === 'deferred' ? Clock : Search} className="mb-0">
      <span className="font-medium text-fg">{title}</span>
      {lead.decision_note && <> · <bdi>{lead.decision_note}</bdi></>}
      <span className="block text-xs"><DecidedBy lead={lead} /></span>
    </Notice>
  );
}
