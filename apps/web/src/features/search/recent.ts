// The records a person opened lately, kept on this device per person: the quick search lists them before anything is
// typed. Only the name and the address are kept; opening one reads the record afresh.

import { useEffect } from 'react';
import { useProfile } from '@/features/auth/index.ts';
import type { FoundRecord, RecordKind } from './api.ts';

export const RECENT_LIMIT = 6;
const KINDS: readonly RecordKind[] = ['company', 'person', 'lead'];
export const recentKey = (profileId: string) => `ymt.recent.${profileId}`;

function isRecord(value: unknown): value is FoundRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<Record<keyof FoundRecord, unknown>>;
  return KINDS.some((kind) => kind === record.kind) && typeof record.id === 'number' && typeof record.title === 'string'
    && (record.detail === null || typeof record.detail === 'string') && typeof record.to === 'string' && record.to.startsWith('/');
}

/** Latest first; nothing when the device keeps no storage or holds something else under the key. */
export function readRecent(profileId: string): FoundRecord[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(recentKey(profileId)) ?? '[]');
    return Array.isArray(stored) ? stored.filter(isRecord).slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

export function rememberRecord(profileId: string, record: FoundRecord): void {
  const others = readRecent(profileId).filter((item) => item.to !== record.to);
  try {
    window.localStorage.setItem(recentKey(profileId), JSON.stringify([record, ...others].slice(0, RECENT_LIMIT)));
  } catch {
    // A full or blocked storage only means no list of recent records.
  }
}

/** Called by a record's page: puts the record at the top of the person's recent ones. */
export function useRememberRecord({ kind, id, title, detail, to }: FoundRecord): void {
  const profile = useProfile();
  useEffect(() => {
    rememberRecord(profile.id, { kind, id, title, detail, to });
  }, [profile.id, kind, id, title, detail, to]);
}
