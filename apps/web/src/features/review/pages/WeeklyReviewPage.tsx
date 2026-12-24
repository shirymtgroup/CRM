// Review (/review), made to be shown in the weekly meeting: the companies waiting for a decision one at a time, a
// decision in two clicks, and a summary of the meeting. Every detail of the leads, and the deferred and rejected ones,
// are in the full list (/review/list).

import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { useDecideLead } from '@/features/leads/hooks/useDecideLead.ts';
import { assignLead, offeringsQuery, type LeadDecision } from '@/features/leads/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { Button, ButtonLink, Card, EmptyState, ErrorBox, PageBody, PageHeader, ProgressBar, SegmentedControl, SkeletonRows, useHotkeys, useToast } from '@/shared/ui/index.ts';
import { reviewQueueQuery } from '../api.ts';
import { WeeklyCompany } from '../components/WeeklyCompany.tsx';
import { WeeklyDecision } from '../components/WeeklyDecision.tsx';
import { orderQueue, scoreQueue } from '../queue.ts';
import { WEEKLY_OUTCOMES, weeklyCard, type WeeklyDecisionMade } from '../weekly.ts';

const EVERYONE = 'all';
type Step = 'start' | 'companies' | 'summary';

function Summary({ made, left, onBack }: { made: readonly WeeklyDecisionMade[]; left: number; onBack: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="tight text-xl font-bold text-fg">{t('review.weekly.summary')}</h2>
        {left > 0 && <p className="mt-1 text-sm text-muted">{left === 1 ? t('review.weekly.summaryLeftOne') : t('review.weekly.summaryLeft', { count: left })}</p>}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {WEEKLY_OUTCOMES.map((outcome) => {
          const rows = made.filter((item) => item.outcome === outcome);
          return (
            <section key={outcome} aria-label={t(`review.weekly.${outcome}`)} className="rounded-tile border border-line p-3">
              <h3 className="mb-1.5 text-sm font-semibold text-fg">{t(`review.weekly.${outcome}`)} · {rows.length}</h3>
              {rows.length === 0 ? <p className="text-sm text-subtle">{t('review.weekly.summaryNone')}</p> : (
                <ul className="flex flex-col text-sm">
                  {rows.map((item) => (
                    <li key={item.leadId} className="flex justify-between gap-2 border-t border-line py-1.5">
                      <Link to={`/leads/${item.leadId}`} className="min-w-0 truncate font-medium text-link hover:underline"><bdi>{item.company}</bdi></Link>
                      {item.owner && <bdi className="shrink-0 text-muted">{item.owner}</bdi>}
                    </li>
                  ))}
                </ul>
              )}
              {outcome === 'accept' && rows.length > 0 && (
                <ButtonLink to="/flow" variant="secondary" size="sm" className="mt-2">{t('review.openFlow')}</ButtonLink>
              )}
            </section>
          );
        })}
      </div>
      {left > 0 && <div><Button variant="secondary" onClick={onBack}>{t('review.weekly.continue')}</Button></div>}
    </div>
  );
}

export function WeeklyReviewPage() {
  const [params] = useSearchParams();
  // The views of the full list used to live at this address.
  if (params.has('view')) return <Navigate to={`/review/list?${params.toString()}`} replace />;
  return <WeeklyReview />;
}

function WeeklyReview() {
  const { t, dir } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const me = useProfile();
  const queue = useQuery(reviewQueueQuery('review'));
  const offerings = useQuery(offeringsQuery());
  const people = useQuery(peopleQuery());
  const { decide, busy } = useDecideLead();
  const [assigning, setAssigning] = useState(false);
  const [whose, setWhose] = useState(EVERYONE);
  const [step, setStep] = useState<Step>('start');
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [made, setMade] = useState<readonly WeeklyDecisionMade[]>([]);

  const ordered = useMemo(
    () => (queue.data && !offerings.isPending ? orderQueue(scoreQueue(queue.data, offerings.data ?? []), 'review').map((entry) => entry.lead) : []),
    [queue.data, offerings.data, offerings.isPending],
  );
  const undecided = ordered.filter((lead) => !made.some((item) => item.leadId === lead.id));
  const waiting = undecided.filter((lead) => whose === EVERYONE || lead.owner_id === whose);
  const found = waiting.findIndex((lead) => lead.id === currentId);
  const index = Math.max(0, found);
  const lead = waiting[index];
  const persons = people.data ?? [];
  const owners = persons.filter((person) => undecided.some((item) => item.owner_id === person.id));

  function go(to: number) {
    const next = waiting[to];
    if (next) setCurrentId(next.id);
    else setStep('summary');
  }

  function back() {
    if (index === 0) setStep('start');
    else go(index - 1);
  }

  const forward = () => go(index + 1);
  useHotkeys(step !== 'companies' ? {} : dir === 'rtl' ? { arrowleft: forward, arrowright: back } : { arrowright: forward, arrowleft: back });

  async function save(choice: LeadDecision, ownerId: string | null) {
    if (!lead || choice.decision === 'defer') return;
    const next = waiting[index + 1] ?? null;
    // The database wants an owner before any decision (R-REV-02): the person chosen, else the one who has it, else me.
    const owner = ownerId ?? lead.owner_id ?? me.id;
    let failure: string | null = null;
    if (owner !== lead.owner_id) {
      setAssigning(true);
      try {
        await assignLead(lead.id, owner);
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      }
      setAssigning(false);
    }
    failure ??= await decide(lead.id, choice);
    if (failure !== null) {
      toast({ tone: 'error', title: t('leads.review.failed', { reason: failure }) });
      return;
    }
    const outcome = choice.decision;
    setMade((list) => [...list, { leadId: lead.id, company: lead.company.name, outcome, owner: persons.find((person) => person.id === ownerId)?.display_name ?? null }]);
    toast({
      tone: 'success',
      title: t(`review.weekly.saved.${outcome}`, { company: lead.company.name }),
      action: outcome === 'accept' ? { label: t('review.openFlow'), onClick: () => { void navigate('/flow'); } } : undefined,
    });
    if (next) setCurrentId(next.id);
    else setStep('summary');
  }

  const content = (() => {
    if (queue.error) return <ErrorBox message={queue.error.message} onRetry={() => { void queue.refetch(); }} />;
    if (queue.data === undefined || offerings.isPending) return <SkeletonRows rows={6} />;
    if (step === 'summary' || (step === 'companies' && !lead)) return <Summary made={made} left={waiting.length} onBack={() => setStep('companies')} />;
    if (undecided.length === 0) {
      return (
        <EmptyState icon={Inbox} title={t('review.empty.review')} action={<ButtonLink to="/search" variant="primary">{t('review.goTemplates')}</ButtonLink>}>
          {t('review.emptyHint')}
        </EmptyState>
      );
    }
    if (step === 'start' || !lead) {
      return (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <h2 className="tight text-2xl font-bold text-fg">
            {waiting.length === 1 ? t('review.weekly.start.one') : t('review.weekly.start.title', { count: waiting.length })}
          </h2>
          <p className="max-w-md text-sm text-muted">{t('review.weekly.start.body')}</p>
          {owners.length > 1 && (
            <SegmentedControl
              label={t('review.weekly.whose')}
              value={whose}
              onChange={setWhose}
              options={[
                { key: EVERYONE, label: t('review.weekly.everyone'), count: undecided.length },
                ...owners.map((person) => ({ key: person.id, label: person.display_name, count: undecided.filter((item) => item.owner_id === person.id).length })),
              ]}
            />
          )}
          <Button variant="primary" size="lg" className="mt-2" onClick={() => setStep('companies')}>{t('review.weekly.start.button')}</Button>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <Button variant="secondary" size="sm" onClick={back}>{t('review.weekly.previous')}</Button>
          <span className="tabular">{t('review.weekly.left', { count: waiting.length })}</span>
          <div className="min-w-24 flex-1"><ProgressBar label={t('review.weekly.progress')} value={made.length} max={made.length + waiting.length} /></div>
          <Button variant="secondary" size="sm" onClick={forward}>{t('review.weekly.skip')}</Button>
          <Button variant="secondary" size="sm" onClick={() => setStep('summary')}>{t('review.weekly.finish')}</Button>
        </div>
        <WeeklyCompany lead={lead} />
        <WeeklyDecision key={lead.id} people={persons} question={weeklyCard(lead).question ?? ''} busy={busy || assigning}
          onDecide={(choice, ownerId) => { void save(choice, ownerId); }} />
      </div>
    );
  })();

  return (
    <PageBody>
      <PageHeader title={t('review.title')} actions={<ButtonLink to="/review/list" variant="ghost">{t('review.allLeads')}</ButtonLink>} />
      <Card className="mx-auto w-full max-w-3xl">{content}</Card>
    </PageBody>
  );
}
