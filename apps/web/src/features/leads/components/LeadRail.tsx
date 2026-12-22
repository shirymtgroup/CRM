// The side of a lead page: its details (the owner is changed here), who to talk to and how to reach them, the score and
// the company's markets. A part with nothing in it is left out.

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MAX_FOLLOWUPS_HARD_LIMIT } from '@ymt/domain';
import type { TimelineEntry } from '@/features/activities/index.ts';
import { MarketsSection } from '@/features/companies/components/MarketsSection.tsx';
import { readMarkets } from '@/features/companies/index.ts';
import { ContactLinks } from '@/features/contacts/components/ContactLinks.tsx';
import { OptOutMark } from '@/features/contacts/components/OptOutMark.tsx';
import { SuggestedPeople } from '@/features/contacts/components/PeopleSection.tsx';
import type { Contact } from '@/features/contacts/index.ts';
import { outreachSettingsQuery } from '@/features/outreach/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Avatar, InlineEdit, PropertyList, Section, useToast, type PropertyItem } from '@/shared/ui/index.ts';
import { assignLead, type LeadDetail, type LeadEvidence } from '../api.ts';
import { LEAD_CHANGE } from '../hooks/useLeadProgress.ts';
import { needTypeLabel } from '../labels.ts';
import type { leadScore } from '../score.ts';
import { LeadScoreCard } from './LeadScore.tsx';

interface LeadRailProps {
  lead: LeadDetail;
  accepted: boolean;
  evidence: LeadEvidence | undefined;
  score: ReturnType<typeof leadScore> | null;
  entries: readonly TimelineEntry[];
  contacts: readonly Contact[];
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

/** How many follow-ups were sent, of how many at most. */
function Followups({ sent }: { sent: number }) {
  const settings = useQuery(outreachSettingsQuery());
  const max = Math.min(settings.data?.max_followups ?? MAX_FOLLOWUPS_HARD_LIMIT, MAX_FOLLOWUPS_HARD_LIMIT);
  return <bdi className="tabular font-medium text-fg">{sent} / {max}</bdi>;
}

const PEOPLE_SHOWN = 4;

/** Who to talk to: the people the timeline of the lead mentions first, then the company's others, and those an agent suggested. */
function LeadPeople({ lead, evidence, entries, contacts }: Pick<LeadRailProps, 'lead' | 'evidence' | 'entries' | 'contacts'>) {
  const { t } = useI18n();
  const mentioned = new Set(entries.flatMap((entry) => (entry.contact ? [entry.contact.id] : [])));
  const known = contacts.filter((contact) => contact.status === 'confirmed');
  const people = [...known.filter((contact) => mentioned.has(contact.id)), ...known.filter((contact) => !mentioned.has(contact.id))];
  const suggested = (evidence?.company.contacts ?? []).filter((person) => person.status === 'suggested' && (person.lead_id === null || person.lead_id === lead.id));
  if (people.length === 0 && suggested.length === 0) return null;
  return (
    <Section
      title={t('leads.people')}
      actions={people.length > PEOPLE_SHOWN && <Link to={`/companies/${lead.company.id}`} className="text-xs font-medium text-link hover:underline">{t('leads.allPeople', { count: people.length })}</Link>}
    >
      {people.length > 0 && (
        <ul className="flex flex-col gap-3">
          {people.slice(0, PEOPLE_SHOWN).map((person) => (
            <li key={person.id} className="flex items-center gap-2.5 text-sm">
              <Avatar name={person.full_name} size={32} />
              <div className="min-w-0 flex-1">
                <div dir="auto" className="truncate font-semibold">{person.full_name}</div>
                {person.job_title && <div dir="auto" className="truncate text-xs text-subtle">{person.job_title}</div>}
                <OptOutMark contact={person} />
              </div>
              <span className="flex shrink-0 items-center"><ContactLinks contact={person} /></span>
            </li>
          ))}
        </ul>
      )}
      {suggested.length > 0 && <SuggestedPeople people={suggested} />}
    </Section>
  );
}

export function LeadRail({ lead, accepted, evidence, score, entries, contacts, onError }: LeadRailProps) {
  const { t } = useI18n();
  const format = useFormat();
  const followups = lead.drafts.filter((draft) => draft.kind === 'approach_followup' && draft.status === 'sent').length;
  // Only what the page does not say elsewhere: the need, the company, the country and the state are in its title and next step.
  const details: PropertyItem[] = [
    // A lead nobody owns is assigned from its next step.
    { key: 'owner', label: t('leads.field.owner'), value: lead.owner_id === null ? null : <OwnerField lead={lead} onError={onError} /> },
    { key: 'needType', label: t('leads.field.needType'), value: needTypeLabel(t, lead.need_type) },
    { key: 'origin', label: t('leads.field.origin'), value: `${t(lead.origin === 'research' ? 'leads.origin.research' : 'leads.origin.manual')} · ${format.date(lead.created_at)}` },
    ...(lead.decided_at && accepted ? [{ key: 'decided', label: t('leads.field.decided'), value: format.date(lead.decided_at) }] : []),
    ...(accepted ? [{ key: 'followups', label: t('leads.followups'), value: <Followups sent={followups} /> }] : []),
    ...(lead.replied_at ? [{ key: 'replied', label: t('leads.field.replied'), value: format.date(lead.replied_at) }] : []),
    ...(lead.closed_at ? [{ key: 'closed', label: t('leads.field.closed'), value: format.date(lead.closed_at) }] : []),
  ];
  const markets = readMarkets(evidence?.company.markets ?? []);
  return (
    <>
      <Section title={t('leads.details')}><PropertyList items={details} /></Section>
      <LeadPeople lead={lead} evidence={evidence} entries={entries} contacts={contacts} />
      {score && <Section title={t('score.title')}><LeadScoreCard score={score} /></Section>}
      {Object.keys(markets).length > 0 && <MarketsSection companyId={lead.company.id} markets={markets} />}
    </>
  );
}
