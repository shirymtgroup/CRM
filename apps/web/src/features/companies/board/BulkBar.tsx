// The bar that floats over the board while companies are selected: set the status, the owner or approach-again of
// all of them at once (one write per company, in sequence, then one toast with the count), or clear the selection.

import { X } from 'lucide-react';
import { TRACKER_STATUSES, REAPPROACH } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { CellPicker, type PickerOption } from './CellPicker.tsx';
import { ownerOptions, reapproachOptions, statusOptions } from './cells.tsx';
import type { BoardEdit } from './edits.ts';
import type { BoardPeople } from './model.ts';

interface BulkBarProps {
  count: number;
  people: BoardPeople;
  onApply: (edit: BoardEdit) => void;
  onClear: () => void;
}

const BAR_BUTTON = 'inline-flex h-9 items-center rounded-control px-3 text-sm font-medium text-surface hover:bg-surface/15';

export function BulkBar({ count, people, onApply, onClear }: BulkBarProps) {
  const { t } = useI18n();
  if (count === 0) return null;
  const action = (label: string, options: readonly PickerOption[], pick: (value: string) => void) => (
    <CellPicker
      label={label}
      options={options}
      selected={[]}
      onPick={pick}
      trigger={(props) => <button type="button" {...props} className={BAR_BUTTON}>{label}</button>}
    />
  );
  return (
    <div
      role="toolbar"
      aria-label={t('companies.board.bulkLabel')}
      className="animate-rise fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex w-max max-w-[calc(100vw-1rem)] flex-wrap items-center gap-1 rounded-card bg-fg py-1.5 ps-4 pe-1.5 text-surface shadow-e3 md:bottom-6"
    >
      <span className="me-2 text-sm font-semibold" aria-live="polite">{t('companies.board.selected', { count })}</span>
      {action(t('companies.board.bulkStatus'), statusOptions(t), (value) => {
        const status = TRACKER_STATUSES.find((item) => item === value);
        if (status) onApply({ kind: 'status', status });
      })}
      {action(t('companies.board.bulkOwner'), ownerOptions(t, people, false), (value) => onApply({ kind: 'owner', ownerId: value === '' ? null : value }))}
      {action(t('companies.board.bulkReapproach'), reapproachOptions(t), (value) => {
        onApply({ kind: 'fields', changes: { reapproach: REAPPROACH.find((item) => item === value) ?? null } });
      })}
      <button type="button" onClick={onClear} aria-label={t('companies.board.bulkClear')} className={`${BAR_BUTTON} px-2`}>
        <X aria-hidden="true" size={16} />
      </button>
    </div>
  );
}
