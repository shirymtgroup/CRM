// Numbered steps of a multi-step form. The lead-flow steps and deal stages use StepTracker.

import type { ReactNode } from 'react';
import { Check } from 'lucide-react';

export interface Step {
  key: string;
  label: ReactNode;
}

interface StepperProps {
  steps: readonly Step[];
  /** Index of the current step; `steps.length` means every step is done. */
  current: number;
  label: string;
}

const DOT_CLASSES = { done: 'bg-success text-white', current: 'bg-primary text-on-primary', todo: 'bg-sunken text-subtle ring-1 ring-inset ring-line' } as const;

export function Stepper({ steps, current, label }: StepperProps) {
  return (
    <ol aria-label={label} className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-2">
      {steps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li key={step.key} aria-current={state === 'current' ? 'step' : undefined} className="flex items-center gap-2">
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold transition-colors transition-ui ${DOT_CLASSES[state]}`}>
              {state === 'done' ? <Check aria-hidden="true" size={13} strokeWidth={3} className="animate-pop" /> : index + 1}
            </span>
            <span className={`text-sm ${state === 'todo' ? 'text-subtle' : 'font-medium text-fg'}`}>{step.label}</span>
            {index < steps.length - 1 && <span aria-hidden="true" className={`mx-1 h-px w-5 sm:w-8 ${state === 'done' ? 'bg-success' : 'bg-line-strong'}`} />}
          </li>
        );
      })}
    </ol>
  );
}
