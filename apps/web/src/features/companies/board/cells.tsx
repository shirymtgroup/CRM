// The cells of a board row that edit: status, owner, mandate and approach-again open a picker; the next step and the
// segment are edited in place; the next step's date is a date field. Each one saves through the board's edits
// (optimistic, see useBoardEdits). Also the small distribution bar of a group.

import { useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { TRACKER_STATUSES, REAPPROACH, type BoardStatus, type Reapproach } from '@ymt/domain';
import { shortDay, useI18n, type Translate } from '@/shared/i18n/index.ts';
import { Avatar, InlineEdit, useToast } from '@/shared/ui/index.ts';
import { COMPANY_LIMITS } from '../components/NewCompanyDialog.tsx';
import type { CompanyListRow, MandateOption } from '../types.ts';
import { CellPicker, type PickerOption, type PickerTriggerProps } from './CellPicker.tsx';
import { NONE_SWATCH, personFill, reapproachLabel, reapproachSwatch, statusLabel, statusSwatch, type Swatch } from './display.ts';
import type { BoardEdit } from './edits.ts';
import type { EditOutcome } from './useBoardEdits.ts';
import { mandateLabel, type BoardPeople } from './model.ts';

export type EditRow = (id: number, edit: BoardEdit) => Promise<EditOutcome>;

const FILL_BUTTON = 'flex h-9 w-full min-w-0 items-center justify-center gap-1 px-2 text-sm font-medium transition-[filter] transition-ui hover:brightness-95 focus-visible:outline-offset-[-2px]';

/** The trigger look shared by the coloured cells: the whole cell is the button. */
function FillButton({ swatch, label, value, ...props }: { swatch: Swatch; label: string; value: string } & PickerTriggerProps) {
  return (
    <button type="button" {...props} aria-label={label} title={value} className={FILL_BUTTON} style={{ background: swatch.fill, color: swatch.ink }}>
      <span className="truncate">{value}</span>
    </button>
  );
}

export function statusOptions(t: Translate): PickerOption[] {
  return TRACKER_STATUSES.map((status) => ({ value: status, label: statusLabel(t, status), swatch: statusSwatch(status) }));
}

export function reapproachOptions(t: Translate): PickerOption[] {
  return [
    ...REAPPROACH.map((value) => ({ value, label: reapproachLabel(t, value), swatch: reapproachSwatch(value) })),
    { value: '', label: t('companies.board.clear') },
  ];
}

export function ownerOptions(t: Translate, people: BoardPeople, hasLead: boolean): PickerOption[] {
  return [
    ...people.order.map((id) => ({ value: id, label: people.name(id), lead: <Avatar name={people.name(id)} /> })),
    { value: '', label: t('companies.board.unassigned'), disabled: hasLead, hint: hasLead ? t('companies.board.leadKeepsOwner') : undefined },
  ];
}

export function StatusCell({ row, onEdit }: { row: CompanyListRow; onEdit: EditRow }) {
  const { t } = useI18n();
  const field = t('companies.board.column.status');
  const value = statusLabel(t, row.board_status);
  return (
    <CellPicker
      label={t('companies.board.cellOf', { field, name: row.name })}
      options={statusOptions(t)}
      selected={[row.board_status]}
      focusKey={`status-${row.id}`}
      onPick={(status) => {
        const picked = TRACKER_STATUSES.find((item) => item === status);
        if (picked && picked !== row.board_status) void onEdit(row.id, { kind: 'status', status: picked });
      }}
      trigger={(props) => <FillButton {...props} swatch={statusSwatch(row.board_status)} label={t('companies.board.cell', { field, value })} value={value} />}
    />
  );
}

export function OwnerCell({ row, people, onEdit }: { row: CompanyListRow; people: BoardPeople; onEdit: EditRow }) {
  const { t } = useI18n();
  const field = t('companies.board.column.owner');
  const name = row.owner_id === null ? null : people.name(row.owner_id);
  return (
    <CellPicker
      label={t('companies.board.cellOf', { field, name: row.name })}
      options={ownerOptions(t, people, row.current_lead !== null)}
      selected={[row.owner_id ?? '']}
      focusKey={`owner-${row.id}`}
      onPick={(value) => {
        const ownerId = value === '' ? null : value;
        if (ownerId !== row.owner_id) void onEdit(row.id, { kind: 'owner', ownerId });
      }}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          title={name ?? t('companies.board.unassigned')}
          className="flex h-9 w-full min-w-0 items-center gap-1.5 px-2 text-start text-sm hover:bg-hover focus-visible:outline-offset-[-2px]"
        >
          {/* The name is said with the field ("Owner: Shir Cohen"); the initials are only drawn. */}
          <span className="sr-only">{`${field}:`}</span>{' '}
          {name === null
            ? <><span aria-hidden="true" className="inline-block h-6 w-6 shrink-0 rounded-full border border-dashed border-line-strong" /><span className="truncate text-subtle">{t('companies.board.unassigned')}</span></>
            : <><PersonDot fill={personFill(people.order, row.owner_id)} name={name} /><span className="truncate text-fg"><bdi>{name}</bdi></span></>}
        </button>
      )}
    />
  );
}

/** A person's initials on their board colour. */
export function PersonDot({ fill, name }: { fill: string; name: string }) {
  return (
    <span aria-hidden="true" className="relative inline-flex shrink-0">
      <Avatar name={name} />
      <span className="absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface" style={{ background: fill }} />
    </span>
  );
}

export function MandateCell({ row, mandates, onEdit }: { row: CompanyListRow; mandates: readonly MandateOption[]; onEdit: EditRow }) {
  const { t } = useI18n();
  const field = t('companies.board.column.mandate');
  const codes = row.search_template_codes;
  const known = mandates.map((mandate) => mandate.code);
  const options: PickerOption[] = [
    ...mandates.map((mandate) => ({ value: mandate.code, label: `${mandate.code} · ${mandate.name}` })),
    ...codes.filter((code) => !known.includes(code)).map((code) => ({ value: code, label: code })),
  ];
  const label = mandateLabel(codes);
  return (
    <CellPicker
      label={t('companies.board.cellOf', { field, name: row.name })}
      options={options}
      selected={codes}
      multiple
      focusKey={`mandate-${row.id}`}
      onPick={(code) => {
        const next = codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code];
        void onEdit(row.id, { kind: 'fields', changes: { search_template_codes: next } });
      }}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={t('companies.board.cell', { field, value: label === '' ? t('companies.board.noMandate') : label })}
          title={label === '' ? undefined : label}
          className="flex h-9 w-full min-w-0 items-center justify-center gap-1 overflow-hidden px-2 hover:bg-hover focus-visible:outline-offset-[-2px]"
        >
          {codes.length === 0
            ? <span className="text-subtle">—</span>
            : [...codes].sort().map((code) => (
              <span key={code} dir="ltr" className="shrink-0 rounded-xs border border-primary-line bg-primary-soft px-1.5 text-2xs font-semibold leading-[18px] text-link">{code}</span>
            ))}
        </button>
      )}
    />
  );
}

export function ReapproachCell({ row, onEdit }: { row: CompanyListRow; onEdit: EditRow }) {
  const { t } = useI18n();
  const field = t('companies.board.column.reapproach');
  const value = row.reapproach === null ? null : reapproachLabel(t, row.reapproach);
  return (
    <CellPicker
      label={t('companies.board.cellOf', { field, name: row.name })}
      options={reapproachOptions(t)}
      selected={row.reapproach === null ? [] : [row.reapproach]}
      focusKey={`reapproach-${row.id}`}
      onPick={(picked) => {
        const next: Reapproach | null = REAPPROACH.find((item) => item === picked) ?? null;
        if (next !== row.reapproach) void onEdit(row.id, { kind: 'fields', changes: { reapproach: next } });
      }}
      trigger={(props) => (row.reapproach === null
        ? (
          <button type="button" {...props} aria-label={t('companies.board.cell', { field, value: t('companies.board.noReapproach') })}
            className="flex h-9 w-full items-center justify-center px-2 text-subtle hover:bg-hover focus-visible:outline-offset-[-2px]">—</button>
        )
        : <FillButton {...props} swatch={reapproachSwatch(row.reapproach)} label={t('companies.board.cell', { field, value: value ?? '' })} value={value ?? ''} />)}
    />
  );
}

/** The next step's text: the company's next-step task. Empty text never deletes the task. */
export function NextStepCell({ row, onEdit }: { row: CompanyListRow; onEdit: EditRow }) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <InlineEdit
      value={row.next_step?.description ?? null}
      label={t('companies.board.cellOf', { field: t('companies.board.column.nextStep'), name: row.name })}
      placeholder={t('companies.board.add')}
      className="truncate"
      display={(text) => <bdi title={text}>{text}</bdi>}
      onError={(message) => toast({ tone: 'error', title: message })}
      onSave={async (text) => {
        if (text === null) return;
        if (text.length > NEXT_STEP_MAX) throw new Error(t('companies.tooLong', { field: t('companies.board.column.nextStep'), max: NEXT_STEP_MAX }));
        await onEdit(row.id, { kind: 'nextStep', text });
      }}
    />
  );
}

export function SegmentCell({ row, onEdit }: { row: CompanyListRow; onEdit: EditRow }) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <InlineEdit
      value={row.industry === '' ? null : row.industry}
      label={t('companies.board.cellOf', { field: t('companies.board.column.segment'), name: row.name })}
      placeholder={t('companies.board.add')}
      className="truncate"
      display={(text) => <bdi title={text}>{text}</bdi>}
      onError={(message) => toast({ tone: 'error', title: message })}
      onSave={async (text) => {
        // The sector is required on a company: an emptied field keeps the old one.
        if (text === null) return;
        if (text.length > COMPANY_LIMITS.industry) throw new Error(t('companies.tooLong', { field: t('companies.board.column.segment'), max: COMPANY_LIMITS.industry }));
        await onEdit(row.id, { kind: 'fields', changes: { industry: text } });
      }}
    />
  );
}

const YEAR_FROM = 1900;
/** The database's limit on a task's text (tasks_text_limits). */
export const NEXT_STEP_MAX = 500;

/**
 * The next step's date. At rest it reads as the short day of DESIGN.md ("6.12", "6 Dec"), or a dash when there is none;
 * hovered or focused, the browser's date field shows. A date picked from the calendar saves at once; a date typed digit
 * by digit saves once its year is a real one (or when the field is left), so "0002" on the way to "2026" is never stored.
 * Disabled (no saved next step yet), it stays a dash.
 */
export function DateField({ value, onSave, label, overdue, disabled, hint, className = '' }: {
  value: string | null; onSave: (next: string | null) => void; label: string; overdue: boolean; disabled: boolean; hint?: string; className?: string;
}) {
  const { t, language } = useI18n();
  const [draft, setDraft] = useState(value ?? '');
  const [shown, setShown] = useState(value);
  // A save elsewhere (the side panel, a refetch) replaces what the field shows.
  if (shown !== value) {
    setShown(value);
    setDraft(value ?? '');
  }
  function commit(text: string) {
    const next = text === '' ? null : text;
    if (next !== value) onSave(next);
  }
  const ink = overdue ? 'font-semibold text-danger-fg' : 'text-fg';
  // The browser's own text (and its "dd/mm/yyyy" for an empty field) is hidden at rest; the short day is drawn instead.
  const resting = 'text-transparent [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-datetime-edit]:opacity-0';
  const awake = disabled ? '' : 'hover:text-inherit focus:text-inherit hover:[&::-webkit-calendar-picker-indicator]:opacity-100 focus:[&::-webkit-calendar-picker-indicator]:opacity-100 hover:[&::-webkit-datetime-edit]:opacity-100 focus:[&::-webkit-datetime-edit]:opacity-100';
  const restingText = value === null ? '—' : shortDay(value, language);
  return (
    <span className={`relative flex min-w-0 items-center gap-1 ${ink} ${className}`}>
      <input
        type="date"
        aria-label={label}
        title={hint}
        disabled={disabled}
        value={draft}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          if (text === '' || Number(text.slice(0, 4)) >= YEAR_FROM) commit(text);
        }}
        onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit(draft);
        }}
        className={`peer h-8 min-w-0 flex-1 rounded-control border border-transparent bg-transparent px-1 text-sm tabular hover:border-line-strong disabled:cursor-not-allowed disabled:hover:border-transparent ${resting} ${awake}`}
      />
      <span
        aria-hidden="true"
        data-testid="date-shown"
        className={`pointer-events-none absolute inset-y-0 start-1 flex items-center text-sm tabular ${value === null ? 'text-subtle' : ''} ${disabled ? '' : 'peer-hover:invisible peer-focus:invisible'}`}
      >
        {restingText}
      </span>
      {overdue && <><CircleAlert aria-hidden="true" size={14} className="shrink-0 text-danger-fg" /><span className="sr-only">{t('companies.board.overdue')}</span></>}
    </span>
  );
}

/** How many rows have each value, as one bar of coloured parts. Read out as text ("Status: LinkedIn sent 3, Proposal 1"). */
export function DistributionBar({ field, parts }: { field: string; parts: readonly { label: string; count: number; fill: string }[] }) {
  const { t } = useI18n();
  if (parts.length === 0) return null;
  const text = t('companies.board.distribution', {
    field, parts: parts.map((part) => t('companies.board.part', { label: part.label, count: part.count })).join(', '),
  });
  return (
    <div role="img" aria-label={text} title={text} className="flex h-5 min-w-16 overflow-hidden rounded-xs ring-1 ring-inset ring-line">
      {parts.map((part) => <span key={part.label} className="block h-full" style={{ background: part.fill, flexGrow: part.count }} />)}
    </div>
  );
}

export function statusParts(t: Translate, counts: readonly [BoardStatus, number][]) {
  return counts.map(([status, count]) => ({ label: statusLabel(t, status), count, fill: statusSwatch(status).fill }));
}

export function reapproachParts(t: Translate, counts: readonly [Reapproach | '', number][]) {
  return counts.map(([value, count]) => ({
    label: value === '' ? t('companies.board.noReapproach') : reapproachLabel(t, value), count, fill: value === '' ? NONE_SWATCH.fill : reapproachSwatch(value).fill,
  }));
}
