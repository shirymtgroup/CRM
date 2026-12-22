// A small card that leads to a lead's page: the business need, the stage (open) or the status, and for an accepted
// lead its value and model.

import { Link } from 'react-router-dom';
import { ACCEPTED_STATUSES } from '@ymt/domain';
import { leadStageLabel } from '@/features/flow/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { AgentMark, StatusBadge, statusTone } from '@/shared/ui/index.ts';
import type { CompanyLead } from '../api.ts';
import { dealModelLabel, leadStatusLabel } from '../labels.ts';

export function LeadLinkCard({ lead }: { lead: CompanyLead }) {
  const { t } = useI18n();
  const format = useFormat();
  const accepted = ACCEPTED_STATUSES.some((status) => status === lead.status);
  return (
    <Link to={`/leads/${lead.id}`} className="block rounded-card border border-line px-3.5 py-3 transition-colors transition-ui hover:bg-sunken">
      <span className="block text-xs text-subtle">{t('leads.lead')} · <bdi>{lead.target_country}</bdi></span>
      <b dir="auto" className="mb-2 mt-0.5 block truncate font-semibold text-fg">{lead.business_need}</b>
      <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <StatusBadge tone={statusTone('lead', lead.status)}>
          {lead.status === 'open' && lead.stage !== null ? leadStageLabel(t, lead.stage) : leadStatusLabel(t, lead.status)}
        </StatusBadge>
        {accepted && lead.deal_model !== null && (
          <span className="tabular"><bdi>{format.usd(lead.expected_value_usd)}</bdi> · {dealModelLabel(t, lead.deal_model)}</span>
        )}
        {lead.via_agent && <AgentMark>{t('leads.foundByAgent')}</AgentMark>}
      </span>
    </Link>
  );
}
