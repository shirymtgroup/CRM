// Horizontal progress stepper (deal stages, multi-step forms).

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

const DOT_CLASSES = { done: 'bg-success text-white', current: 'bg-primary text-on-primary', todo: 'bg-sunken text-subtle' } as const;

export function Stepper({ steps, current, label }: StepperProps) {
  return (
    <ol aria-label={label} className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-3">
      {steps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li key={step.key} aria-current={state === 'current' ? 'step' : undefined} className="flex items-center gap-2">
            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-bold transition-colors transition-ui ${DOT_CLASSES[state]}`}>
              {state === 'done' ? <Check aria-hidden="true" size={15} strokeWidth={3} className="animate-pop" /> : index + 1}
            </span>
            <span className={`text-sm ${state === 'todo' ? 'text-subtle' : 'font-medium text-fg'}`}>{step.label}</span>
            {index < steps.length - 1 && <span aria-hidden="true" className={`mx-1 h-px w-6 sm:w-10 ${state === 'done' ? 'bg-success' : 'bg-line-strong'}`} />}
          </li>
        );
      })}
    </ol>
  );
}
