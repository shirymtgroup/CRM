// Saving board edits optimistically: the cached list changes at once, the writes run one after another, a refused
// write puts its company back as it was and says why in a toast, and afterwards every screen showing the same data
// (the list, the company page, the lead, tasks and timelines) reads it again.

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useProfile } from '@/features/auth/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { useToast } from '@/shared/ui/index.ts';
import { companiesListQuery } from '../api.ts';
import type { CompanyListRow } from '../types.ts';
import { applyEdit, runEdit, type BoardEdit } from './edits.ts';

/** The queries that show what a board edit changes. */
const AFFECTED: readonly (readonly string[])[] = [['companies'], ['leads'], ['tasks'], ['activities']];

export interface EditOutcome {
  saved: number;
  failed: number;
}

export function useBoardEdits() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const me = useProfile().id;

  const apply = useCallback(async (ids: readonly number[], edit: BoardEdit, bulk: boolean): Promise<EditOutcome> => {
    const { queryKey } = companiesListQuery();
    const before = new Map((queryClient.getQueryData(queryKey) ?? []).map((row) => [row.id, row]));
    // "Unassigned" for several companies: a lead always keeps an owner (assign_lead needs one), so companies with a
    // lead are left as they are, and the toast says how many.
    const kept = bulk && edit.kind === 'owner' && edit.ownerId === null ? ids.filter((id) => (before.get(id)?.current_lead ?? null) !== null) : [];
    const work = ids.filter((id) => !kept.includes(id));
    const wanted = new Set(work);
    const show = () => queryClient.setQueryData(queryKey, (rows: CompanyListRow[] | undefined) => rows?.map((row) => (wanted.has(row.id) ? applyEdit(row, edit, me) : row)));
    // Shown at once, so the cell (and its focus) moves with the click; shown again once a read in flight is cancelled,
    // as cancelling puts back what the cache held when that read began. applyEdit sets values, so twice is the same as once.
    show();
    await queryClient.cancelQueries({ queryKey });
    show();

    const failed = new Set<number>();
    let reason = '';
    for (const id of work) {
      const row = before.get(id);
      if (row === undefined) continue;
      try {
        await runEdit(row, edit, me);
      } catch (error) {
        failed.add(id);
        reason ||= error instanceof Error ? error.message : String(error);
      }
    }
    if (failed.size > 0) {
      queryClient.setQueryData(queryKey, (rows: CompanyListRow[] | undefined) => rows?.map((row) => (failed.has(row.id) ? (before.get(row.id) ?? row) : row)));
    }
    for (const key of AFFECTED) void queryClient.invalidateQueries({ queryKey: key });

    const saved = work.length - failed.size;
    if (bulk) {
      if (failed.size > 0) toast({ tone: 'error', title: t('companies.board.bulkFailed', { failed: failed.size, count: work.length }), body: reason });
      else if (kept.length > 0) toast({ tone: 'success', title: t('companies.board.bulkDoneKept', { count: saved, kept: kept.length }) });
      else toast({ tone: 'success', title: saved === 1 ? t('companies.board.bulkDoneOne') : t('companies.board.bulkDone', { count: saved }) });
    } else if (failed.size > 0) {
      toast({ tone: 'error', title: t('companies.board.saveFailed'), body: reason });
    }
    return { saved, failed: failed.size };
  }, [queryClient, toast, t, me]);

  /** One change to one company. */
  const edit = useCallback((id: number, change: BoardEdit) => apply([id], change, false), [apply]);
  /** The same change to several companies, in sequence; one toast with the count. */
  const editMany = useCallback((ids: readonly number[], change: BoardEdit) => apply(ids, change, true), [apply]);
  return { edit, editMany };
}
