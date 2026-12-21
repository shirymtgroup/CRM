// What a lead rests on: the need and why now, the quoted evidence with its source, check and date, the warnings set
// when it was found, what no source states, and the company's cited facts. Shared by the Review screen and the lead
// page; the data comes from `leadEvidenceQuery` or the review queue (both `LeadEvidence`).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleHelp, CircleOff, Radio, TriangleAlert } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Badge, Button, CountBadge, ErrorBox, EvidenceFact, EvidenceList, Notice, Quote, Section, SourceLink, StatusBadge, statusTone } from '@/shared/ui/index.ts';
import { LIVE_TRIGGER_KINDS, setTriggerLive, type CompanyFact, type LeadEvidence } from '../api.ts';
import { evidenceCheckLabel, factFieldLabel, flagLabel } from '../labels.ts';

/** Flags shown as their own notice above the reading, with what to do about them. */
const NOTICE_FLAGS = ['possible_duplicate', 'rejected_before'] as const;
/** Facts shown first: the ones that decide a lead (score rule R-SCO-09), then the rest in their stored order. */
const KEY_FIELDS = ['israel_connection', 'employees', 'revenue', 'export_proof'];
const FACTS_SHOWN = 6;

export function EvidenceCheckBadge({ check }: { check: string }) {
  const { t } = useI18n();
  return <StatusBadge tone={statusTone('evidenceCheck', check)}>{evidenceCheckLabel(t, check)}</StatusBadge>;
}

/** The quoted sentence, the page it is from, whether it was found there, and when the page was published. */
export function EvidenceQuote({ lead }: { lead: Pick<LeadEvidence, 'evidence_quote' | 'evidence_check' | 'evidence_date' | 'source'> }) {
  const { t } = useI18n();
  const format = useFormat();
  if (!lead.evidence_quote) return <p className="text-sm text-subtle">{t('evidence.noQuote')}</p>;
  const date = lead.evidence_date ?? lead.source?.published_on ?? null;
  return (
    <Quote source={(
      <>
        {lead.source && <SourceLink href={lead.source.url} />}
        <EvidenceCheckBadge check={lead.evidence_check} />
        {date && <span>{t('evidence.published', { date: format.date(date) })}</span>}
      </>
    )}>
      {lead.evidence_quote}
    </Quote>
  );
}

/** The warnings of a lead: a possible duplicate and an earlier rejection as notices, the others as badges. */
export function LeadFlags({ lead }: { lead: Pick<LeadEvidence, 'flags' | 'company'> }) {
  const { t } = useI18n();
  const notices = NOTICE_FLAGS.filter((flag) => lead.flags.includes(flag));
  const others = lead.flags.filter((flag) => !NOTICE_FLAGS.some((item) => item === flag));
  if (lead.flags.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {notices.map((flag) => (
        <Notice key={flag} tone="signal" icon={TriangleAlert} className="mb-0">
          <span className="font-medium">{flagLabel(t, flag)}.</span>{' '}
          {t(flag === 'possible_duplicate' ? 'evidence.duplicateNotice' : 'evidence.rejectedBeforeNotice')}{' '}
          <Link to={`/companies/${lead.company.id}`} className="font-medium underline underline-offset-2">{t('evidence.companyPage')}</Link>
        </Notice>
      ))}
      {others.length > 0 && (
        <ul aria-label={t('evidence.flags')} className="flex flex-wrap gap-1.5">
          {others.map((flag) => <li key={flag}><Badge tone="signal">{flagLabel(t, flag)}</Badge></li>)}
        </ul>
      )}
    </div>
  );
}

/** What no source states, as one quiet notice. */
export function UnknownsNotice({ unknowns }: { unknowns: readonly string[] }) {
  const { t } = useI18n();
  if (unknowns.length === 0) return null;
  return (
    <Notice icon={CircleHelp} className="mb-0">
      {t('evidence.unknowns', { list: unknowns.map((item) => factFieldLabel(t, item)).join(' · ') })}
    </Notice>
  );
}

/** The need (unless the page shows it as its title), the reason to act now and the evidence. */
export function WhyNow({ lead, title, showNeed = true }: { lead: LeadEvidence; title: string; showNeed?: boolean }) {
  const { t } = useI18n();
  return (
    <Section title={title}>
      <div className="flex flex-col gap-3.5">
        {showNeed && <p dir="auto" className="whitespace-pre-wrap text-md leading-6 text-fg">{lead.business_need}</p>}
        {lead.reason_to_act && (
          <div>
            <h4 className="text-xs font-semibold text-muted">{t('evidence.reasonToAct')}</h4>
            <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm text-fg">{lead.reason_to_act}</p>
          </div>
        )}
        {lead.proposed_service && (
          <div>
            <h4 className="text-xs font-semibold text-muted">{t('evidence.proposedService')}</h4>
            <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm text-fg">{lead.proposed_service}</p>
          </div>
        )}
        <EvidenceQuote lead={lead} />
        <TriggerLive lead={lead} />
      </div>
    </Section>
  );
}

/** For a job posting or a distributor search: is the page still live? The last check, and a way to record a new one. */
export function TriggerLive({ lead }: { lead: Pick<LeadEvidence, 'id' | 'trigger_kind' | 'trigger_live' | 'trigger_checked_at'> }) {
  const { t } = useI18n();
  const format = useFormat();
  const save = useAction(setTriggerLive, { invalidates: [['leads']] });
  if (!lead.trigger_kind || !LIVE_TRIGGER_KINDS.includes(lead.trigger_kind)) return null;
  const checked = lead.trigger_checked_at ? format.date(lead.trigger_checked_at) : null;
  const state = lead.trigger_live === null || checked === null
    ? t('evidence.live.unchecked')
    : t(lead.trigger_live ? 'evidence.live.yes' : 'evidence.live.gone', { date: checked });
  return (
    <div role="group" aria-label={t('evidence.live.label')} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">{state}</span>
      <Button size="sm" variant="secondary" icon={Radio} disabled={save.busy} onClick={() => { void save.run(lead.id, true); }}>{t('evidence.live.markLive')}</Button>
      <Button size="sm" variant="ghost" icon={CircleOff} disabled={save.busy} onClick={() => { void save.run(lead.id, false); }}>{t('evidence.live.markGone')}</Button>
      <ErrorBox message={save.error} />
    </div>
  );
}

/** The key facts first, then the others in their stored order. */
export function orderFacts(facts: readonly CompanyFact[]): CompanyFact[] {
  const rank = (fact: CompanyFact) => {
    const index = KEY_FIELDS.indexOf(fact.field);
    return index === -1 ? KEY_FIELDS.length : index;
  };
  return facts.map((fact, index) => ({ fact, index })).sort((a, b) => rank(a.fact) - rank(b.fact) || a.index - b.index).map(({ fact }) => fact);
}

/**
 * The company's cited facts: value, source and quote; the first six, then "Show all". `folded`: only the title and the
 * number until the person asks for them, and nothing at all when there are none.
 */
export function CompanyFacts({ facts, folded = false }: { facts: readonly CompanyFact[]; folded?: boolean }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const [shut, setShut] = useState(folded);
  const ordered = orderFacts(facts);
  const shown = all ? ordered : ordered.slice(0, FACTS_SHOWN);
  if (folded && ordered.length === 0) return null;
  return (
    <Section
      title={t('evidence.facts')}
      badge={folded && <CountBadge tone="quiet" count={ordered.length} label={t('evidence.factCount', { count: ordered.length })} />}
      actions={folded && <Button size="sm" variant="ghost" aria-expanded={!shut} onClick={() => setShut(!shut)}>{t(shut ? 'evidence.show' : 'evidence.hide')}</Button>}
    >
      {shut ? null : ordered.length === 0 ? <p className="text-sm text-subtle">{t('evidence.noFacts')}</p> : (
        <>
          <EvidenceList>
            {shown.map((fact) => (
              <EvidenceFact
                key={fact.id}
                label={factFieldLabel(t, fact.field)}
                value={(
                  <>
                    <bdi>{fact.value}</bdi>
                    {fact.quote && <span dir="auto" className="mt-0.5 block text-xs font-normal text-muted">“{fact.quote}”</span>}
                  </>
                )}
                source={fact.source?.url}
              />
            ))}
          </EvidenceList>
          {ordered.length > FACTS_SHOWN && (
            <Button variant="ghost" size="sm" className="mt-1" onClick={() => setAll(!all)}>
              {all ? t('evidence.showFewer') : t('evidence.showAll', { count: ordered.length })}
            </Button>
          )}
        </>
      )}
    </Section>
  );
}
