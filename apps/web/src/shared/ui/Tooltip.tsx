// Hover/focus tooltip. The trigger references it with aria-describedby (pass `id` through).

import { useId, type ReactNode } from 'react';
import { Kbd } from './Kbd.tsx';

interface TooltipProps {
  /** No label: the children render alone, with no wrapper. */
  label: string | undefined;
  /** The control's keyboard shortcut, shown after the label. */
  kbd?: string;
  children: (tooltipId: string | undefined) => ReactNode;
  className?: string;
}

export function Tooltip({ label, kbd, children, className = '' }: TooltipProps) {
  const id = useId();
  if (!label) return children(undefined);
  return (
    <span className={`group/tip relative inline-flex ${className}`}>
      {children(id)}
      <span
        role="tooltip"
        id={id}
        className="pointer-events-none absolute bottom-full start-1/2 z-50 mb-1.5 flex w-max max-w-64 -translate-x-1/2 items-center gap-1.5 whitespace-normal rounded-control bg-fg px-2 py-1 text-xs font-medium text-surface opacity-0 shadow-e2 transition-opacity transition-ui group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 rtl:translate-x-1/2"
      >
        {label}
        {kbd && <Kbd keys={kbd} tone="onSolid" />}
      </span>
    </span>
  );
}
