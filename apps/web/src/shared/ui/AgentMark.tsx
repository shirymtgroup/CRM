// Marks what an agent found or wrote: the violet badge with the sparkle.

import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { Badge } from './Badge.tsx';

interface AgentMarkProps {
  /** E.g. "Found by Shir's agent", "Agent draft". */
  children: ReactNode;
  className?: string;
}

export function AgentMark({ children, className = '' }: AgentMarkProps) {
  return (
    <Badge tone="agent" className={className}>
      <Sparkles aria-hidden="true" size={12} className="shrink-0" />
      {children}
    </Badge>
  );
}
