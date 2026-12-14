// "My lead flow": the eight steps as bars with their counts. An amber bar means a card at that step waits for me.
// Each row opens the Lead flow filtered to that step.

import { Link } from 'react-router-dom';
import { LEAD_FLOW_STEPS } from '@ymt/domain';
import { needsYou } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { useFlowText } from '@/features/flow/components/flowText.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { ButtonLink, Card, ProgressBar } from '@/shared/ui/index.ts';

export function MyFlowCard({ cards }: { cards: readonly LeadFlowBoardCard[] }) {
  const { t } = useI18n();
  const text = useFlowText();
  const steps = LEAD_FLOW_STEPS.map((step) => {
    const inStep = cards.filter((card) => card.flow.step === step);
    return { step, count: inStep.length, you: inStep.filter(needsYou).length };
  });
  const most = Math.max(1, ...steps.map((step) => step.count));
  return (
    <Card title={t('today.myFlow')} actions={<ButtonLink to="/flow" variant="ghost" size="sm">{t('today.myFlow.open')}</ButtonLink>} padded={false}>
      <ul className="py-1.5">
        {steps.map(({ step, count, you }) => {
          const label = you > 0 ? t('today.myFlow.rowYou', { step: text.stepLabel(step), count, you }) : t('today.myFlow.row', { step: text.stepLabel(step), count });
          return (
            <li key={step}>
              {/* Named by what it shows (step and count); the bar is decoration and the share waiting for the person is spoken. */}
              <Link to={`/flow?step=${step}&needs=all`} className="grid grid-cols-[112px_minmax(0,1fr)_24px] items-center gap-2.5 px-3 py-1.5 text-xs text-muted transition-colors transition-ui hover:bg-sunken hover:text-fg">
                <span className="truncate">{text.stepLabel(step)}</span>
                <span aria-hidden="true"><ProgressBar value={count} max={most} tone={you > 0 ? 'signal' : 'chart'} label={label} /></span>
                <b className="tabular text-end text-fg">{count}</b>
                {you > 0 && <span className="sr-only">{t('today.myFlow.youShort', { you })}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-3 pt-1 text-xs text-subtle">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-signal" />{t('today.legend.you')}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-chart" />{t('today.legend.other')}</span>
      </p>
    </Card>
  );
}
