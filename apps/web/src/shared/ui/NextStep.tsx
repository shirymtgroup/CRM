// The one next-step block of a record: what happens next, who it waits for, and the button that does it.

import { useId, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

const TONES = {
  /** It waits for the signed-in person. */
  you: { box: 'border-primary-line bg-primary-soft', edge: 'next-action-accent', icon: 'text-primary' },
  /** It waits for someone else. */
  wait: { box: 'border-line bg-sunken', edge: 'bg-line-strong', icon: 'text-muted' },
  won: { box: 'border-success-line bg-success-soft', edge: 'bg-brand-green', icon: 'text-success-fg' },
  /** The next step is an agent's. */
  agent: { box: 'border-agent-line bg-agent-soft', edge: 'bg-agent-fg', icon: 'text-agent-fg' },
} as const;
export type NextStepTone = keyof typeof TONES;

interface NextStepProps {
  tone?: NextStepTone;
  icon: LucideIcon;
  /** Small label above the title, e.g. "Next step". */
  eyebrow: ReactNode;
  title: ReactNode;
  /** One line of help. */
  children?: ReactNode;
  /** The one primary button (size "lg"). */
  action?: ReactNode;
  secondary?: ReactNode;
  className?: string;
}

export function NextStep({ tone = 'you', icon: Icon, eyebrow, title, children, action, secondary, className = '' }: NextStepProps) {
  const titleId = useId();
  const look = TONES[tone];
  return (
    <section aria-labelledby={titleId} className={`relative flex flex-wrap items-center gap-x-3.5 gap-y-3 overflow-hidden rounded-card border px-4 py-3.5 md:flex-nowrap ${look.box} ${className}`}>
      <span aria-hidden="true" className={`absolute inset-y-0 start-0 w-[3px] ${look.edge}`} />
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-surface shadow-e1 ${look.icon}`}>
        <Icon aria-hidden="true" size={20} />
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <div className="label-caps text-xs font-semibold text-subtle">{eyebrow}</div>
        <h2 id={titleId} className="text-lg font-semibold leading-[22px] text-fg">{title}</h2>
        {children && <p className="text-sm text-muted">{children}</p>}
      </div>
      {(action || secondary) && (
        <div className="flex w-full shrink-0 flex-wrap gap-2 *:flex-1 md:ms-auto md:w-auto md:flex-nowrap md:*:flex-none">
          {secondary}
          {action}
        </div>
      )}
    </section>
  );
}
