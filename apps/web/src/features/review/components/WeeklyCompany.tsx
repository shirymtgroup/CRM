// One company of the weekly review: what it does, three facts, and the reason for it beside the open question.

import type { ReactNode } from 'react';
import type { LeadEvidence } from '@/features/leads/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { AgentMark, Avatar, Badge, SourceLink } from '@/shared/ui/index.ts';
import type { BriefAnswer } from '@/shared/lib/companyBrief.ts';
import { weeklyCard } from '../weekly.ts';

const ANSWER_LOOK: Record<BriefAnswer, string> = { yes: 'text-success-fg', no: 'text-danger-fg', check: 'text-signal-fg' };

function Fact({ label, value, look = 'text-fg', note, url }: { label: string; value: string | null; look?: string; note: string | null; url: string | null }) {
  const { t } = useI18n();
  return (
    <div className="flex min-w-0 flex-col rounded-tile border border-line bg-surface px-3.5 py-2.5">
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className="min-w-0">
        <span dir="auto" className={`block text-md font-semibold ${value === null ? 'text-muted' : look}`}>{value ?? t('brief.unknown')}</span>
        {(note !== null || url !== null) && (
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {note !== null && <bdi>{note}</bdi>}
            {url !== null && <SourceLink href={url}>{t('brief.source')}</SourceLink>}
          </span>
        )}
      </dd>
    </div>
  );
}

function Side({ title, tone, children }: { title: string; tone: string; children: ReactNode }) {
  return (
    <section className={`rounded-tile px-3.5 py-3 ${tone}`}>
      <h3 className="mb-1 text-xs font-semibold">{title}</h3>
      <p dir="auto" className="text-base text-fg">{children}</p>
    </section>
  );
}

export function WeeklyCompany({ lead }: { lead: LeadEvidence }) {
  const { t } = useI18n();
  const card = weeklyCard(lead);
  const answer = (value: BriefAnswer | null) => (value === null ? null : t(`brief.${value}`));
  const look = (value: BriefAnswer | null) => (value === null ? undefined : ANSWER_LOOK[value]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={lead.company.name} shape="company" size={32} />
        <div className="min-w-0 flex-1">
          <h2 className="tight text-xl font-bold text-fg"><bdi>{lead.company.name}</bdi></h2>
          <p dir="auto" className="text-sm text-muted">{card.about}</p>
        </div>
        <Badge tone="info"><bdi>{lead.target_country}</bdi></Badge>
      </div>
      <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Fact label={t('brief.abroad')} value={answer(card.abroad.answer)} look={look(card.abroad.answer)} note={card.abroad.note} url={card.abroad.url} />
        <Fact label={t('brief.worth')} value={card.worth.text} note={card.worth.note} url={card.worth.url} />
        <Fact label={t('brief.home')} value={answer(card.home.answer)} look={look(card.home.answer)}
          note={card.home.note ?? (card.home.basis === null ? null : t(`brief.${card.home.basis}`))} url={card.home.url} />
      </dl>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Side title={t('review.weekly.why')} tone="bg-success-soft text-success-fg">{card.why}</Side>
        <Side title={t('review.weekly.question')} tone="bg-signal-soft text-signal-fg">{card.question ?? t('review.weekly.noQuestion')}</Side>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span>
          {t('review.weekly.contact')}: {card.contact
            ? <><bdi className="font-medium text-fg">{card.contact.name}</bdi>{card.contact.title && <>, <bdi>{card.contact.title}</bdi></>}</>
            : t('review.weekly.noContact')}
        </span>
        {lead.owner && <span>{t('review.weekly.owner', { name: lead.owner.display_name })}</span>}
        {card.byAgent && <AgentMark>{t('brief.byAgent')}</AgentMark>}
      </p>
    </div>
  );
}
