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
  /** `top` (default): centred above the control. `end`: beside it, for controls at the edge of the screen. */
  side?: 'top' | 'end';
}

const SIDES = {
  top: 'bottom-full start-1/2 mb-1.5 -translate-x-1/2 rtl:translate-x-1/2',
  end: 'start-full top-1/2 ms-1.5 -translate-y-1/2',
} as const;

export function Tooltip({ label, kbd, children, className = '', side = 'top' }: TooltipProps) {
  const id = useId();
  if (!label) return children(undefined);
  return (
    <span className={`group/tip relative inline-flex ${className}`}>
      {children(id)}
      <span
        role="tooltip"
        id={id}
        className={`pointer-events-none absolute z-50 flex w-max max-w-64 items-center gap-1.5 whitespace-normal rounded-control bg-fg px-2 py-1 text-xs font-medium text-surface opacity-0 shadow-e2 transition-opacity transition-ui group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 ${SIDES[side]}`}
      >
        {label}
        {kbd && <Kbd keys={kbd} tone="onSolid" />}
      </span>
    </span>
  );
}
