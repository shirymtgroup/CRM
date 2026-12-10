// The timeline of a company or a lead, newest first. Notes the database writes itself (a stage change, a closing,
// a reopening) are shown as steps in words, not as their stored text.

import { ACTIVITY_CHANNELS, ACTIVITY_DIRECTIONS, CLOSE_REASONS, LEAD_STAGES } from '@ymt/domain';
import { History } from 'lucide-react';
import { useFormat, useI18n, type StringKey, type Translate } from '@/shared/i18n/index.ts';
import { AgentMark, EmptyState, Timeline, TimelineItem } from '@/shared/ui/index.ts';
import type { TimelineEntry } from '../api.ts';

function oneOf<Value extends string>(list: readonly Value[], value: string): value is Value {
  return list.some((item) => item === value);
}

const STAGE_NOTE = /^stage: (\S+) → (\S+)$/;
const CLOSED_NOTE = /^Closed: (won|lost)(?: \(([a-z_]+)\))?(?: – ([\s\S]*))?$/;

export type SystemNote =
  | { kind: 'stage'; from: string; to: string }
  | { kind: 'closed'; outcome: 'won' | 'lost'; reason: string | null; note: string | null }
  | { kind: 'reopened' };

/** Reads a note the database wrote by itself; null for anything a person wrote. */
export function parseSystemNote(entry: Pick<TimelineEntry, 'channel' | 'direction' | 'summary'>): SystemNote | null {
  if (entry.channel !== 'note' || entry.direction !== 'internal') return null;
  const stage = STAGE_NOTE.exec(entry.summary);
  if (stage?.[1] && stage[2]) return { kind: 'stage', from: stage[1], to: stage[2] };
  const closed = CLOSED_NOTE.exec(entry.summary);
  if (closed) return { kind: 'closed', outcome: closed[1] === 'won' ? 'won' : 'lost', reason: closed[2] ?? null, note: closed[3] ?? null };
  if (entry.summary === 'Reopened') return { kind: 'reopened' };
  return null;
}

/** Stage notes written before the three stages (2026-12-10) keep their old words. */
const OLD_STAGES = ['research', 'outreach', 'call', 'proposal', 'contract'] as const;

function stageName(t: Translate, stage: string): string {
  if (oneOf(LEAD_STAGES, stage)) return t(`leadStage.${stage}` satisfies StringKey);
  return oneOf(OLD_STAGES, stage) ? t(`activities.oldStage.${stage}` satisfies StringKey) : stage;
}

function systemTitle(t: Translate, note: SystemNote): string {
  if (note.kind === 'stage') return t('activities.stageMoved', { stage: stageName(t, note.to) });
  if (note.kind === 'reopened') return t('activities.reopened');
  if (note.outcome === 'won') return t('activities.closedWon');
  const reason = note.reason !== null && oneOf(CLOSE_REASONS, note.reason) ? t(`closeReason.${note.reason}` satisfies StringKey) : note.reason;
  return reason ? t('activities.closedLostBecause', { reason }) : t('activities.closedLost');
}

interface ActivityTimelineProps {
  entries: readonly TimelineEntry[];
  /** Accessible name of the list. */
  label: string;
}

export function ActivityTimeline({ entries, label }: ActivityTimelineProps) {
  const { t } = useI18n();
  const format = useFormat();
  if (entries.length === 0) return <EmptyState icon={History} title={t('activities.empty')}>{t('activities.emptyHint')}</EmptyState>;
  return (
    <Timeline label={label}>
      {entries.map((entry) => {
        const time = <time dateTime={entry.occurred_at}>{format.dateTime(entry.occurred_at)}</time>;
        const system = parseSystemNote(entry);
        if (system) {
          return (
            <TimelineItem key={entry.id} kind="step" title={systemTitle(t, system)} time={time} actor={entry.user?.display_name}
              body={system.kind === 'closed' && system.note ? system.note : undefined} />
          );
        }
        const channel = oneOf(ACTIVITY_CHANNELS, entry.channel) ? entry.channel : 'note';
        const direction = oneOf(ACTIVITY_DIRECTIONS, entry.direction) ? entry.direction : 'internal';
        const title = direction === 'internal'
          ? t(`channel.${channel}` satisfies StringKey)
          : `${t(`channel.${channel}` satisfies StringKey)} · ${t(`activities.direction.${direction}` satisfies StringKey)}`;
        return (
          <TimelineItem key={entry.id} kind={channel} title={title} time={time} actor={entry.user?.display_name} body={entry.summary}>
            {(entry.contact || entry.via_agent) && (
              <span className="flex flex-wrap items-center gap-2">
                {entry.contact && <bdi>{t('activities.withContact', { name: entry.contact.full_name })}</bdi>}
                {entry.via_agent && <AgentMark>{t('activities.viaAgent')}</AgentMark>}
              </span>
            )}
          </TimelineItem>
        );
      })}
    </Timeline>
  );
}
