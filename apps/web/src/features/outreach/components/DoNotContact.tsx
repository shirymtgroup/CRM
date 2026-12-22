// Lists → Do-not-contact: the addresses nobody is written to (e-mail, phone, LinkedIn profile, or a whole domain),
// with a search, "Add an entry" (kind, value, reason) and removal with a confirmation (rules R-DNC-01 to R-DNC-04).
// The database normalises a value before it stores and compares it, and refuses one that is already listed.

import { useId, useState, type SubmitEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldBan, Trash2 } from 'lucide-react';
import { DO_NOT_CONTACT_KINDS } from '@ymt/domain';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import {
  Button, DataTable, Dialog, EmptyState, ErrorBox, FieldLabel, FilterBar, IconButton, SearchField, Select, TextInput, Textarea, useConfirm, useToast,
  type DataColumn,
} from '@/shared/ui/index.ts';
import { addDoNotContact, doNotContactQuery, removeDoNotContact, type DoNotContactEntry, type DoNotContactKind } from '../api.ts';
import { useOutreachAction } from '../hooks/useOutreachAction.ts';
import { dncKindLabel } from '../labels.ts';

const SHOWN = 200;
const VALUE_MAX = 300;
const REASON_MAX = 300;
const INVALIDATES = [['exclusions'], ['drafts'], ['leads'], ['companies']] as const;

export function matchesEntry(row: Pick<DoNotContactEntry, 'value' | 'reason' | 'kind'>, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === '') return true;
  return [row.value, row.reason].some((value) => value?.toLowerCase().includes(needle));
}

export function DoNotContactList() {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const confirm = useConfirm();
  const rows = useQuery(doNotContactQuery());
  const [search, setSearch] = useState('');
  const remove = useOutreachAction(removeDoNotContact, { invalidates: INVALIDATES });
  const shown = (rows.data ?? []).filter((row) => matchesEntry(row, search));

  async function onRemove(row: DoNotContactEntry) {
    const value = row.value ?? '';
    const sure = await confirm({ title: t('dnc.removeTitle', { value }), body: t('dnc.removeBody'), confirmLabel: t('dnc.remove'), tone: 'danger' });
    if (!sure) return;
    if (await remove.run(row.id)) toast({ tone: 'success', title: t('dnc.removed', { value }) });
  }

  const columns: DataColumn<DoNotContactEntry>[] = [
    { key: 'kind', label: t('dnc.column.kind'), width: '120px', render: (row) => dncKindLabel(t, row.kind) },
    { key: 'value', label: t('dnc.column.value'), render: (row) => <bdi dir="ltr" className="break-all font-medium text-fg">{row.value}</bdi> },
    { key: 'reason', label: t('dnc.column.reason'), priority: 2, render: (row) => <span dir="auto" className="line-clamp-2 text-muted">{row.reason}</span> },
    { key: 'added', label: t('dnc.column.added'), width: '180px', priority: 3, render: (row) => (
      <span className="text-muted">{row.creator ? `${row.creator.display_name} · ` : ''}{format.date(row.created_at)}</span>
    ) },
    { key: 'remove', label: <span className="sr-only">{t('dnc.remove')}</span>, width: '68px', render: (row) => (
      <IconButton icon={Trash2} size="sm" label={t('dnc.removeValue', { value: row.value ?? '' })} disabled={remove.busy}
        onClick={(event) => { event.stopPropagation(); void onRemove(row); }} />
    ) },
  ];

  return (
    <>
      <FilterBar end={rows.data && rows.data.length > 0 ? <span className="text-sm text-muted">{t('dnc.count', { count: format.number(rows.data.length) })}</span> : undefined}>
        <SearchField label={t('dnc.search')} value={search} onChange={setSearch} />
      </FilterBar>
      {remove.error && <div className="px-5 pt-3"><ErrorBox message={t('dnc.removeFailed', { reason: remove.error })} /></div>}
      <DataTable caption={t('lists.tab.contact')} columns={columns} rows={shown.slice(0, SHOWN)}
        loading={rows.data === undefined && !rows.error} error={rows.data === undefined ? rows.error?.message : null} onRetry={() => { void rows.refetch(); }}
        empty={search ? <EmptyState title={t('lists.noMatch')} /> : <EmptyState icon={ShieldBan} title={t('dnc.empty')}>{t('dnc.emptyHint')}</EmptyState>} />
      {shown.length > SHOWN && <p className="px-5 py-3 text-sm text-subtle">{t('lists.showing', { shown: SHOWN, count: format.number(shown.length) })}</p>}
    </>
  );
}

function AddForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const formId = useId();
  const [kind, setKind] = useState<DoNotContactKind>('email');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const add = useOutreachAction(addDoNotContact, { invalidates: INVALIDATES });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (value.trim() === '') return setMissing(true);
    if (await add.run({ kind, value: value.trim(), reason: reason.trim() })) onDone();
    return undefined;
  }

  return (
    <Dialog open onClose={onClose} title={t('dnc.addTitle')} description={t('dnc.addHint')}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} loading={add.busy}>{t('dnc.add')}</Button>
        </>
      )}>
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={add.error} />
        <FieldLabel label={t('dnc.column.kind')} htmlFor={`${formId}-kind`}>
          <Select id={`${formId}-kind`} value={kind} onChange={(event) => setKind(DO_NOT_CONTACT_KINDS.find((item) => item === event.target.value) ?? 'email')}>
            {DO_NOT_CONTACT_KINDS.map((item) => <option key={item} value={item}>{dncKindLabel(t, item)}</option>)}
          </Select>
        </FieldLabel>
        <FieldLabel label={t('dnc.column.value')} htmlFor={`${formId}-value`} required hint={t(`dnc.hint.${kind}` satisfies StringKey)}
          error={missing && value.trim() === '' ? t('dnc.valueRequired') : undefined}>
          <TextInput id={`${formId}-value`} dir="ltr" maxLength={VALUE_MAX} value={value} invalid={missing && value.trim() === ''}
            aria-describedby={`${formId}-value-hint`} onChange={(event) => setValue(event.target.value)} />
        </FieldLabel>
        <FieldLabel label={t('dnc.column.reason')} htmlFor={`${formId}-reason`}>
          <Textarea id={`${formId}-reason`} rows={2} maxLength={REASON_MAX} value={reason} onChange={(event) => setReason(event.target.value)} />
        </FieldLabel>
      </form>
    </Dialog>
  );
}

export function AddDoNotContactDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  return open ? <AddForm onClose={onClose} onDone={onDone} /> : null;
}
