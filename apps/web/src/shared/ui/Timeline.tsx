// What happened on a record, newest first: a vertical line with round icon nodes.

import type { ReactNode } from 'react';
import { ArrowRightLeft, CalendarDays, ListTodo, Mail, MessageCircle, Phone, Sparkles, StickyNote, UserRound, type LucideIcon } from 'lucide-react';
import type { ACTIVITY_CHANNELS } from '@ymt/domain';

export type ActivityChannel = (typeof ACTIVITY_CHANNELS)[number];
export type TimelineKind = ActivityChannel | 'step' | 'agent' | 'task';

// Typed over the domain list: a channel without an icon does not compile.
const CHANNEL_ICONS: Record<ActivityChannel, LucideIcon> = {
  phone: Phone, email: Mail, linkedin: UserRound, whatsapp: MessageCircle, meeting: CalendarDays, note: StickyNote,
};
const OTHER_ICONS: Record<Exclude<TimelineKind, ActivityChannel>, LucideIcon> = { step: ArrowRightLeft, agent: Sparkles, task: ListTodo };
const ICONS: Record<TimelineKind, LucideIcon> = { ...CHANNEL_ICONS, ...OTHER_ICONS };

export function activityIcon(channel: ActivityChannel): LucideIcon {
  return CHANNEL_ICONS[channel];
}

interface TimelineProps {
  /** Accessible name of the list. */
  label: string;
  children: ReactNode;
  className?: string;
}

export function Timeline({ label, children, className = '' }: TimelineProps) {
  return (
    <ol aria-label={label} className={`relative before:absolute before:inset-y-2 before:start-[15px] before:w-px before:bg-line ${className}`}>
      {children}
    </ol>
  );
}

interface TimelineItemProps {
  kind: TimelineKind;
  title: ReactNode;
  /** One muted line under the title. */
  children?: ReactNode;
  time: ReactNode;
  /** Quoted text (a note, a message) in a bubble. */
  body?: ReactNode;
  /** Who did it. */
  actor?: ReactNode;
}

export function TimelineItem({ kind, title, children, time, body, actor }: TimelineItemProps) {
  const Icon = ICONS[kind];
  const agent = kind === 'agent';
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      <span className={`z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${agent ? 'bg-agent-soft text-agent-fg ring-agent-line' : 'bg-surface text-muted ring-line'}`}>
        <Icon aria-hidden="true" size={15} />
      </span>
      <div className="min-w-0 flex-1 pt-[5px]">
        <div className="flex items-baseline gap-2">
          <div className="min-w-0 flex-1 text-sm">
            <span className="font-semibold text-fg">{title}</span>
            {actor && <span className="text-subtle"> · <bdi>{actor}</bdi></span>}
          </div>
          <span className="tabular shrink-0 whitespace-nowrap text-xs text-subtle">{time}</span>
        </div>
        {children && <p className="mt-0.5 text-sm text-muted">{children}</p>}
        {body && <div dir="auto" className="align-parent mt-2 whitespace-pre-wrap rounded-card border border-line bg-sunken px-3 py-2.5 text-sm leading-[22px] text-fg">{body}</div>}
      </div>
    </li>
  );
}
