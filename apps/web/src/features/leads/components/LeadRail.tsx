// The side of a lead page: its score, its details (the need and the owner are edited here), the follow-ups sent so
// far, the people it involves and the company's markets.

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MAX_FOLLOWUPS_HARD_LIMIT } from '@ymt/domain';
import type { TimelineEntry } from '@/features/activities/index.ts';
import { MarketsSection } from '@/features/companies/components/MarketsSection.tsx';
import { readMarkets } from '@/features/companies/index.ts';
import { SuggestedPeople } from '@/features/contacts/components/PeopleSection.tsx';
import type { Contact } from '@/features/contacts/index.ts';
import { outreachSettingsQuery } from '@/features/outreach/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Avatar, InlineEdit, ProgressBar, PropertyList, Section, StatusBadge, statusTone, useToast, type PropertyItem } from '@/shared/ui/index.ts';
import { assignLead, type LeadChanges, type LeadDetail, type LeadEvidence } from '../api.ts';
import { LEAD_CHANGE } from '../hooks/useLeadProgress.ts';
import { leadStatusLabel, needTypeLabel } from '../labels.ts';
import type { leadScore } from '../score.ts';
import { LeadScoreCard } from './LeadScore.tsx';

interface LeadRailProps {
  lead: LeadDetail;
  accepted: boolean;
  evidence: LeadEvidence | undefined;
  score: ReturnType<typeof leadScore> | null;
  entries: readonly TimelineEntry[];
  contacts: readonly Contact[];
  onSave: (changes: LeadChanges) => Promise<void>;
  onError: (message: string) => void;
}

/** Who the lead belongs to, in any status; choosing another person hands it over. */
function OwnerField({ lead, onError }: Pick<LeadRailProps, 'lead' | 'onError'>) {
  const { t } = useI18n();
  const toast = useToast();
  const people = useQuery(peopleQuery());
  const assign = useAction((ownerId: string) => assignLead(lead.id, ownerId), { invalidates: LEAD_CHANGE });
  const listed = people.data ?? (lead.owner ? [lead.owner] : []);
  return (
    <InlineEdit
      label={t('leads.editField', { field: t('leads.field.owner') })}
      placeholder={t('leads.add')}
      type="select"
      required
      value={lead.owner_id}
      options={listed.map((person) => ({ value: person.id, label: person.display_name }))}
      onError={onError}
      onSave={async (next) => {
        if (next === null || await assign.run(next) === undefined) throw new Error(t('leads.saveFailed'));
        toast({ tone: 'success', title: t('leads.ownerChanged', { name: listed.find((person) => person.id === next)?.display_name ?? '' }) });
      }}
    />
  );
}

function Followups({ sent }: { sent: number }) {
  const { t } = useI18n();
  const settings = useQuery(outreachSettingsQuery());
  const max = Math.min(settings.data?.max_followups ?? MAX_FOLLOWUPS_HARD_LIMIT, MAX_FOLLOWUPS_HARD_LIMIT);
  return (
    <Section title={t('leads.followups')}>
      <div className="rounded-card border border-line bg-surface p-3">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1"><ProgressBar value={sent} max={max} label={t('leads.followups')} /></div>
          <b className="tabular text-sm"><bdi>{sent} / {max}</bdi></b>
        </div>
        <p className="mt-2 text-xs text-subtle">{t('leads.followupsSent', { count: sent, max })}</p>
      </div>
    </Section>
  );
}

/** The people the timeline of the lead mentions, and those an agent suggested. */
function LeadPeople({ lead, evidence, entries, contacts }: Pick<LeadRailProps, 'lead' | 'evidence' | 'entries' | 'contacts'>) {
  const { t } = useI18n();
  const people = [...new Map(entries.flatMap((entry) => (entry.contact ? [[entry.contact.id, entry.contact] as const] : []))).values()];
  const jobTitles = new Map(contacts.map((contact) => [contact.id, contact.job_title]));
  const suggested = (evidence?.company.contacts ?? []).filter((person) => person.status === 'suggested' && (person.lead_id === null || person.lead_id === lead.id));
  return (
    <Section title={t('leads.people')}>
      {people.length === 0 ? <p className="text-sm text-subtle">{t('leads.noPeople')}</p> : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {people.map((person) => (
            <li key={person.id} className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
              <Avatar name={person.full_name} size={32} />
              <div className="min-w-0">
                <div className="truncate font-semibold"><bdi>{person.full_name}</bdi></div>
                {jobTitles.get(person.id) && <div className="truncate text-xs text-subtle"><bdi>{jobTitles.get(person.id)}</bdi></div>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {suggested.length > 0 && <SuggestedPeople people={suggested} />}
      <Link to={`/companies/${lead.company.id}`} className="mt-2 block text-sm font-medium text-link hover:underline">{t('leads.companyPage')}</Link>
    </Section>
  );
}

export function LeadRail({ lead, accepted, evidence, score, entries, contacts, onSave, onError }: LeadRailProps) {
  const { t } = useI18n();
  const format = useFormat();
  const followups = lead.drafts.filter((draft) => draft.kind === 'approach_followup' && draft.status === 'sent').length;
  const need = t('leads.field.businessNeed');
  const details: PropertyItem[] = [
    { key: 'need', label: need, value: (
      <InlineEdit label={t('leads.editField', { field: need })} placeholder={t('leads.add')} type="textarea" value={lead.business_need} onError={onError}
        display={(value) => <span dir="auto" className="whitespace-pre-wrap font-normal">{value}</span>}
        onSave={async (next) => {
          if (next === null) throw new Error(t('leads.needRequired'));
          await onSave({ business_need: next });
        }} />
    ) },
    { key: 'status', label: t('leads.field.status'), value: <StatusBadge tone={statusTone('lead', lead.status)}>{leadStatusLabel(t, lead.status)}</StatusBadge> },
    // A lead nobody owns is assigned from its next step.
    { key: 'owner', label: t('leads.field.owner'), value: lead.owner_id === null ? null : <OwnerField lead={lead} onError={onError} /> },
    { key: 'market', label: t('leads.field.targetCountry'), value: lead.target_country },
    { key: 'needType', label: t('leads.field.needType'), value: needTypeLabel(t, lead.need_type) },
    { key: 'origin', label: t('leads.field.origin'), value: t(lead.origin === 'research' ? 'leads.origin.research' : 'leads.origin.manual') },
    { key: 'found', label: t('leads.field.created'), value: format.date(lead.created_at) },
    ...(lead.decided_at ? [{ key: 'decided', label: t('leads.field.decided'), value: format.date(lead.decided_at) }] : []),
    ...(accepted ? [
      { key: 'lastActivity', label: t('leads.field.lastActivity'), value: format.relative(lead.last_activity_at ?? lead.created_at) },
      { key: 'replied', label: t('leads.field.replied'), value: lead.replied_at ? format.date(lead.replied_at) : t('leads.reply.none') },
    ] : []),
    ...(lead.closed_at ? [{ key: 'closed', label: t('leads.field.closed'), value: format.date(lead.closed_at) }] : []),
  ];
  return (
    <>
      {score && <Section title={t('score.title')}><LeadScoreCard score={score} /></Section>}
      <Section title={t('leads.details')}><PropertyList items={details} /></Section>
      {accepted && <Followups sent={followups} />}
      <LeadPeople lead={lead} evidence={evidence} entries={entries} contacts={contacts} />
      {evidence && <MarketsSection companyId={lead.company.id} markets={readMarkets(evidence.company.markets)} />}
    </>
  );
}
