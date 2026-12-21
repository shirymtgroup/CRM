// "My lead flow": how many leads the person has at each step, only the steps that have any. The amber dot marks a step
// where one waits for them. Each row opens the Lead flow filtered to that step.

import { Link } from 'react-router-dom';
import { LEAD_FLOW_STEPS } from '@ymt/domain';
import { needsYou } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { useFlowText } from '@/features/flow/components/flowText.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { Section } from '@/shared/ui/index.ts';

export function MyFlowCard({ cards }: { cards: readonly LeadFlowBoardCard[] }) {
  const { t } = useI18n();
  const text = useFlowText();
  const steps = LEAD_FLOW_STEPS.map((step) => {
    const inStep = cards.filter((card) => card.flow.step === step);
    return { step, count: inStep.length, you: inStep.filter(needsYou).length };
  }).filter(({ count }) => count > 0);
  if (steps.length === 0) return null;
  return (
    <Section title={t('today.myFlow')} landmark>
      <ul className="-mx-2">
        {steps.map(({ step, count, you }) => (
          <li key={step}>
            <Link to={`/flow?step=${step}&needs=all`} className="flex min-h-9 items-center gap-2.5 rounded-control px-2 text-sm text-muted transition-colors transition-ui hover:bg-sunken hover:text-fg">
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${you > 0 ? 'bg-signal' : 'bg-line-strong'}`} />
              <span className="min-w-0 flex-1 truncate">{text.stepLabel(step)}</span>
              <b className="tabular font-semibold text-fg">{count}</b>
              {you > 0 && <span className="sr-only">{t('today.myFlow.youShort', { you })}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
