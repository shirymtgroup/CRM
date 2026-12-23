// The Lead flow board: one column per step. A card moves when the work is done, so nothing is dragged.

import { LEAD_FLOW_STEPS } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { Board, BoardCard, BoardColumn } from '@/shared/ui/index.ts';
import { needsYou } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { FundBadge } from './CompanyKind.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { DueDate } from './FlowTable.tsx';
import { ACTION_ICONS, daysAtStep, useFlowText } from '@/features/flow/components/flowText.ts';

interface FlowBoardProps {
  /** Already filtered and in order. */
  cards: readonly LeadFlowBoardCard[];
  today: string;
}

export function FlowBoard({ cards, today }: FlowBoardProps) {
  const { t } = useI18n();
  const text = useFlowText();
  return (
    <Board label={t('flow.board')}>
      {LEAD_FLOW_STEPS.map((step) => {
        const inStep = cards.filter((card) => card.flow.step === step);
        const waiting = inStep.filter(needsYou).length;
        return (
          <BoardColumn
            key={step}
            title={text.stepLabel(step)}
            count={inStep.length}
            hint={waiting > 0 ? <span className="font-medium text-signal-fg">{t('flow.group.needYou', { count: waiting })}</span> : undefined}
            empty={inStep.length === 0}
            emptyLabel={t('flow.board.empty')}
          >
            {inStep.map((card) => {
              const Icon = ACTION_ICONS[card.flow.next.kind];
              return (
                <BoardCard
                  key={card.id}
                  to={`/leads/${card.id}`}
                  title={<><bdi>{card.company_name}</bdi> <FundBadge kind={card.company_kind} /></>}
                  meta={<><StatusLabel status={card.board_status} /> · <bdi>{card.target_country}</bdi> · {t('flow.daysHere', { count: daysAtStep(card) })}</>}
                  needsYou={needsYou(card)}
                  next={(
                    <>
                      <Icon aria-hidden="true" size={14} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{text.actionLabel(card)}</span>
                      <DueDate card={card} today={today} />
                    </>
                  )}
                />
              );
            })}
          </BoardColumn>
        );
      })}
    </Board>
  );
}
