// The lead open in the review queue: who the company is and what the agent made of it, why now with the evidence,
// the facts and what is unknown, the score with its parts, a few properties and the people the agent suggested.

import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { SuggestedPeople } from '@/features/contacts/components/PeopleSection.tsx';
import { CompanyFacts, LeadFlags, UnknownsNotice, WhyNow } from '@/features/leads/components/LeadEvidence.tsx';
import { LeadScoreCard } from '@/features/leads/components/LeadScore.tsx';
import { needTypeLabel, triggerLabel, verdictLabel, type LeadEvidence, type Offering } from '@/features/leads/index.ts';
import { useFormat, useI18n, type Format } from '@/shared/i18n/index.ts';
import { AgentMark, Avatar, Kbd, PropertyList, Section, StatusBadge, statusTone, type PropertyItem } from '@/shared/ui/index.ts';
import type { QueueEntry } from '../queue.ts';
import { EarlierDecision } from './ReviewBar.tsx';

/** Employees as "50–200" (or one number), else revenue in dollars; null when neither is known. */
export function sizeText(company: LeadEvidence['company'], format: Format): string | null {
  const range = (min: number | null, max: number | null, show: (value: number) => string) => {
    if (min === null && max === null) return null;
    if (min === null || max === null || min === max) return show(max ?? min ?? 0);
    return `${show(min)}–${show(max)}`;
  };
  return range(company.employees_min, company.employees_max, format.number)
    ?? range(company.revenue_usd_min, company.revenue_usd_max, format.usd);
}

interface ReviewDetailProps {
  entry: QueueEntry;
  offerings: readonly Offering[];
  position: number;
  total: number;
}

export function ReviewDetail({ entry, offerings, position, total }: ReviewDetailProps) {
  const { t, language } = useI18n();
  const format = useFormat();
  const { lead, score } = entry;
  const { company } = lead;
  const offering = offerings.find((item) => item.code === lead.service_code);
  const employees = company.employees_min !== null || company.employees_max !== null;
  const size = sizeText(company, format);
  const suggested = company.contacts.filter((person) => person.status === 'suggested' && (person.lead_id === null || person.lead_id === lead.id));

  const properties: PropertyItem[] = [
    { key: 'offering', label: t('review.prop.offering'), value: lead.service_code
      ? <span><span dir="ltr" className="font-medium">{lead.service_code}</span>{offering && <> · {language === 'he' ? offering.name_he : offering.name_en}</>}</span>
      : null },
    { key: 'size', label: t('review.prop.size'), value: size === null ? null : employees ? t('review.employees', { range: size }) : size },
    { key: 'owner', label: t('review.prop.owner'), value: lead.owner?.display_name ?? null },
    { key: 'need', label: t('review.prop.needType'), value: needTypeLabel(t, lead.need_type) },
    { key: 'trigger', label: t('review.prop.trigger'), value: lead.trigger_kind ? triggerLabel(t, lead.trigger_kind) : null },
    { key: 'found', label: t('review.prop.found'), value: format.date(lead.created_at) },
    ...(lead.originator ? [{ key: 'originator', label: t('review.prop.originator'), value: <bdi dir="ltr">{lead.originator}</bdi> }] : []),
  ];

  return (
    <div className="flex flex-col gap-5 p-4 md:p-6">
      <div className="flex items-start gap-3.5">
        <Avatar name={company.name} shape="company" size={40} />
        <div className="min-w-0 flex-1">
          <h2 className="tight text-2xl font-bold text-fg"><bdi>{company.name}</bdi></h2>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
            <bdi>{company.sector ?? company.industry}</bdi>
            <span aria-hidden="true">·</span>
            <bdi>{lead.target_country}</bdi>
            {lead.template && (
              <AgentMark>
                <span dir="ltr">{lead.version
                  ? t('leads.review.templateVersion', { code: lead.template.code, version: lead.version.version })
                  : lead.template.code}</span>
              </AgentMark>
            )}
            {lead.verdict && <StatusBadge tone={statusTone('verdict', lead.verdict)}>{verdictLabel(t, lead.verdict)}</StatusBadge>}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 text-xs text-subtle">
          <span className="tabular">{t('review.position', { index: position, total })}</span>
          <Link to={`/leads/${lead.id}`} className="inline-flex items-center gap-1 font-medium text-link hover:underline">
            {t('review.openCard')}<ArrowUpRight aria-hidden="true" size={14} className="rtl:-scale-x-100" /><Kbd keys="O" className="max-md:hidden" />
          </Link>
        </div>
      </div>

      <EarlierDecision lead={lead} />
      <LeadFlags lead={lead} />

      <div className="grid grid-cols-1 gap-6 min-[1100px]:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex min-w-0 flex-col gap-5">
          <WhyNow lead={lead} title={t('evidence.whyNow')} />
          <CompanyFacts facts={company.facts} />
          <UnknownsNotice unknowns={lead.unknowns} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Section title={t('score.title')}><LeadScoreCard score={score} /></Section>
          <Section title={t('review.properties')}><PropertyList items={properties} /></Section>
        </div>
      </div>

      <Section title={t('review.people')}>
        {suggested.length === 0 ? <p className="text-sm text-subtle">{t('review.noPeople')}</p> : <SuggestedPeople people={suggested} />}
      </Section>
    </div>
  );
}
