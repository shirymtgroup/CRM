// The steps of a lead flow, or the stages of a deal. Two forms: `pills` (compact, read-only) and `stages`
// (equal blocks with the date each was reached; each may be a button that moves the deal).

import { useEffect, useRef, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';

export type StepState = 'done' | 'current' | 'todo' | 'skipped' | 'lost';

export interface TrackerStep {
  key: string;
  label: ReactNode;
  state: StepState;
  /** A second line, e.g. the date the step was reached. Shown in the `stages` form. */
  detail?: ReactNode;
}

interface StepTrackerProps {
  steps: readonly TrackerStep[];
  /** Accessible name of the list. */
  label: string;
  variant?: 'pills' | 'stages';
  /** `stages` only: every block becomes a button. */
  onStepClick?: (key: string) => void;
  /** The state of each step in words, for screen readers. */
  stateLabels: Record<StepState, string>;
  className?: string;
}

const PILL_STATES: Record<StepState, string> = {
  done: 'bg-success-soft text-success-fg',
  current: 'bg-primary font-semibold text-on-primary',
  todo: 'bg-sunken text-subtle',
  skipped: 'bg-sunken text-subtle line-through opacity-55',
  lost: 'bg-danger-soft text-danger-fg',
};

const STAGE_STATES: Record<StepState, string> = {
  done: 'border-t-success bg-surface text-fg',
  current: 'border-t-primary bg-primary-soft font-semibold text-fg',
  todo: 'border-t-line-strong bg-surface text-subtle',
  skipped: 'border-t-line-strong bg-surface text-subtle line-through opacity-55',
  lost: 'border-t-danger bg-danger-soft text-danger-fg',
};

function StateIcon({ state }: { state: StepState }) {
  if (state === 'done') return <Check aria-hidden="true" size={12} strokeWidth={3} className="shrink-0" />;
  if (state === 'lost') return <X aria-hidden="true" size={12} strokeWidth={3} className="shrink-0" />;
  return null;
}

export function StepTracker({ steps, label, variant = 'pills', onStepClick, stateLabels, className = '' }: StepTrackerProps) {
  const list = useRef<HTMLOListElement>(null);

  // On a narrow screen the list scrolls sideways: start with the current step in view.
  useEffect(() => {
    // Only the list itself moves: scrollIntoView would also scroll the page sideways.
    const scroller = list.current;
    const current = scroller?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!scroller || !current) return;
    const box = scroller.getBoundingClientRect();
    const step = current.getBoundingClientRect();
    scroller.scrollLeft += (step.left + step.width / 2) - (box.left + box.width / 2);
  }, []);

  if (variant === 'stages') {
    return (
      <ol ref={list} aria-label={label} className={`no-scrollbar relative flex gap-1 overflow-x-auto ${className}`}>
        {steps.map((step) => {
          const blockClass = `flex h-full w-full min-w-28 flex-col gap-0.5 rounded-control border border-line border-t-2 px-3 py-2 text-start text-sm transition-colors transition-ui ${STAGE_STATES[step.state]}`;
          const content = (
            <>
              <span className="flex items-center gap-1.5 whitespace-nowrap"><StateIcon state={step.state} />{step.label}</span>
              <span className="sr-only">{stateLabels[step.state]}</span>
              <span className="tabular min-h-4 whitespace-nowrap text-xs font-normal text-subtle no-underline">{step.detail}</span>
            </>
          );
          return (
            <li key={step.key} aria-current={step.state === 'current' ? 'step' : undefined} className="min-w-0 flex-1">
              {onStepClick
                ? <button type="button" onClick={() => onStepClick(step.key)} className={`${blockClass} hover:bg-hover`}>{content}</button>
                : <div className={blockClass}>{content}</div>}
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol ref={list} aria-label={label} className={`no-scrollbar relative flex items-center gap-1 overflow-x-auto ${className}`}>
      {steps.map((step, index) => (
        <li key={step.key} aria-current={step.state === 'current' ? 'step' : undefined} className="flex shrink-0 items-center gap-1">
          <span className={`flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${PILL_STATES[step.state]}`}>
            <StateIcon state={step.state} />
            {step.label}
            <span className="sr-only">{stateLabels[step.state]}</span>
          </span>
          {index < steps.length - 1 && <span aria-hidden="true" className="h-px w-2.5 shrink-0 bg-line-strong" />}
        </li>
      ))}
    </ol>
  );
}
