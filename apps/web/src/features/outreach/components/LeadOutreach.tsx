// The Outreach block of a lead page: the lead's drafts and where each one stands, each opening in Outreach. Also the
// "Write first approach" button of an open lead, for its next step.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PenLine } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { AgentMark, Badge, Button, Loaded, Section, SkeletonRows, StatusBadge, statusTone } from '@/shared/ui/index.ts';
import { leadDraftsQuery } from '../api.ts';
import { draftStatusLabel, kindLabel, kindTone, viewOfStatus } from '../labels.ts';
import { firstLine } from '../text.ts';
import { ChannelIcon } from './ChannelIcon.tsx';
import { FirstApproachDialog } from './ComposeDialog.tsx';

/** "Write first approach" for an open lead: the button and its dialog. */
export function WriteFirstApproach({ lead, size = 'md', variant = 'secondary' }: {
  lead: { id: number; status: string; company_name: string };
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (lead.status !== 'open') return null;
  return (
    <>
      <Button size={size} variant={variant} icon={PenLine} onClick={() => setOpen(true)}>{t('outreach.compose.write')}</Button>
      <FirstApproachDialog lead={open ? { id: lead.id, company_name: lead.company_name } : null} onClose={() => setOpen(false)} />
    </>
  );
}

/** The drafts of a lead; nothing when there are none. */
export function LeadOutreach({ leadId }: { leadId: number }) {
  const { t } = useI18n();
  const format = useFormat();
  const drafts = useQuery(leadDraftsQuery(leadId));
  if ((drafts.data ?? []).length === 0 && !drafts.error) return null;
  return (
    <Section title={t('outreach.lead.title')}>
      <Loaded query={drafts} skeleton={<SkeletonRows rows={2} />}>
        {(rows) => (
          <ul aria-label={t('outreach.lead.title')} className="divide-y divide-line rounded-card border border-line">
            {rows.map((draft) => {
              const when = draft.sent_at ?? draft.reviewed_at ?? draft.created_at;
              return (
                <li key={draft.id}>
                  <Link to={`/outreach?view=${viewOfStatus(draft.status)}&draft=${draft.id}`} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2.5 text-sm hover:bg-sunken">
                    <ChannelIcon channel={draft.channel} labelled className="shrink-0 text-subtle" />
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block truncate font-medium text-fg">{draft.subject ?? firstLine(draft.content)}</span>
                      <span className="block truncate text-xs text-subtle">
                        {t('outreach.to', { name: draft.contact?.full_name ?? t('outreach.noContact') })} · {format.date(when)}
                      </span>
                    </span>
                    <Badge tone={kindTone(draft.kind)}>{kindLabel(t, draft.kind)}</Badge>
                    {draft.via_agent && <AgentMark>{t('outreach.agentShort')}</AgentMark>}
                    <StatusBadge tone={statusTone('draft', draft.status)}>{draftStatusLabel(t, draft.status)}</StatusBadge>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Loaded>
    </Section>
  );
}
