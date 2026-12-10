// Initials in a circle (a person) or a rounded square (a company). Decorative beside the name unless given a label.

import { Sparkles } from 'lucide-react';

const SIZES = { 24: 'h-6 w-6 text-2xs', 32: 'h-8 w-8 text-xs', 40: 'h-10 w-10 text-base' } as const;
const ICON_SIZES = { 24: 12, 32: 15, 40: 18 } as const;

/** The first letters of the first two words. Works for Hebrew as well. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => Array.from(word)[0] ?? '').join('').toLocaleUpperCase();
}

interface AvatarProps {
  name: string;
  size?: keyof typeof SIZES;
  shape?: 'person' | 'company';
  /** An agent: violet, with the sparkle instead of initials. */
  agent?: boolean;
  /** Give one only where the name is not written beside the avatar. */
  label?: string;
  className?: string;
}

export function Avatar({ name, size = 24, shape = 'person', agent = false, label, className = '' }: AvatarProps) {
  const look = agent
    ? 'rounded-full bg-agent-soft text-agent-fg'
    : shape === 'company'
      ? 'rounded-tile bg-sunken text-muted ring-1 ring-inset ring-line'
      : 'rounded-full bg-primary-soft text-primary';
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      className={`inline-flex shrink-0 select-none items-center justify-center font-bold ${SIZES[size]} ${look} ${className}`}
    >
      {agent ? <Sparkles aria-hidden="true" size={ICON_SIZES[size]} /> : initials(name)}
    </span>
  );
}
