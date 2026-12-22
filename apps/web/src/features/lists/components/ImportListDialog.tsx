// A watch list from a CSV file (Apollo, Lusha, a trade-show list, our own sheet), or more companies for a list.
// Name, website, country and notes are chosen from the file's columns; columns named like the agent's sheet are kept
// as the card's data. Companies already in the list are skipped by the database by name or website.

import { useState, type SubmitEvent } from 'react';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Notice, TextInput, Textarea } from '@/shared/ui/index.ts';
import { addWatchListRows, importWatchList } from '../api.ts';
import { MAX_IMPORT_ROWS, WATCH_TARGETS, cardColumnsOf, chunks, guessMapping, readWatchRows, type Mapping, type WatchRow, type WatchTarget } from '../importRows.ts';
import { CsvFileFields, MappingFields, RowProblems, useCsvFile } from './CsvPicker.tsx';

const ID = 'import-list';
const LABELS: Record<WatchTarget, StringKey> = { name: 'lists.column.name', website: 'lists.column.website', country: 'lists.column.country', notes: 'lists.column.notes' };
const MAX_NAME = 120;
const MAX_NOTE = 500;

export interface ImportDone {
  listId: number;
  added: number;
  skipped: number;
}

interface ImportListDialogProps {
  open: boolean;
  onClose: () => void;
  /** Adds to this list; without it a new list is made. */
  list?: { id: number; name: string } | null;
  onDone: (result: ImportDone) => void;
}

async function send(list: { id: number } | null, name: string, sourceUrl: string | null, sourceNote: string | null, rows: WatchRow[]): Promise<ImportDone> {
  const [first = [], ...rest] = chunks(rows);
  const total = list
    ? { listId: list.id, ...(await addWatchListRows(list.id, first)) }
    : await importWatchList(name, sourceUrl, sourceNote, first).then((result) => ({ listId: result.watch_list_id, added: result.added, skipped: result.skipped }));
  for (const chunk of rest) {
    const next = await addWatchListRows(total.listId, chunk);
    total.added += next.added;
    total.skipped += next.skipped;
  }
  return total;
}

function DialogBody({ list, onClose, onDone }: Omit<ImportListDialogProps, 'open'>) {
  const { t } = useI18n();
  const picker = useCsvFile();
  const [mapping, setMapping] = useState<Mapping<WatchTarget> | null>(null);
  const [mappedFile, setMappedFile] = useState<string[][] | null>(null);
  const [name, setName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceNote, setSourceNote] = useState('');
  const [tried, setTried] = useState(false);
  const save = useAction((rows: WatchRow[]) => send(list ?? null, name.trim(), sourceUrl.trim() || null, sourceNote.trim() || null, rows),
    { invalidates: [['watch_lists'], ['watch_list_entries']] });

  const rows = picker.csv?.rows ?? null;
  // A new file brings its own guess of the columns (and the list's name from the file's name).
  if (rows !== mappedFile) {
    setMappedFile(rows);
    setMapping(rows ? guessMapping(rows[0] ?? [], WATCH_TARGETS) : null);
    if (rows && !list && name === '' && picker.csv) setName(picker.csv.name.replace(/\.[^.]+$/, '').slice(0, MAX_NAME));
  }
  const header = rows?.[0] ?? [];
  const read = rows && mapping && mapping.name !== null ? readWatchRows(rows, mapping) : [];
  const good = read.flatMap((row) => (row.row ? [row.row] : []));
  const { card, progress } = cardColumnsOf(header);

  const nameProblem = !list && name.trim() === '' ? t('form.required') : !list && name.trim().length > MAX_NAME ? t('lists.problem.tooLong', { max: MAX_NAME }) : null;
  const urlProblem = sourceUrl.trim() !== '' && !/^https?:\/\/\S+$/i.test(sourceUrl.trim()) ? t('lists.problem.url') : null;
  const noteProblem = sourceNote.trim().length > MAX_NOTE ? t('lists.problem.tooLong', { max: MAX_NOTE }) : null;
  const fileProblem = rows === null ? t('lists.import.chooseFile')
    : mapping?.name === null ? t('lists.import.chooseName')
      : good.length === 0 ? t('lists.import.nothing')
        : good.length > MAX_IMPORT_ROWS ? t('lists.import.tooMany', { max: MAX_IMPORT_ROWS }) : null;
  const blocked = nameProblem ?? urlProblem ?? noteProblem ?? fileProblem;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setTried(true);
    if (blocked) return;
    const result = await save.run(good);
    if (result) onDone(result);
  }

  return (
    <form id={ID} noValidate className="flex flex-col gap-4" onSubmit={(event) => { void submit(event); }}>
      <CsvFileFields idPrefix={ID} picker={picker} />
      {!list && (
        <div className="grid grid-cols-1 gap-3">
          <FieldLabel label={t('lists.field.name')} htmlFor={`${ID}-name`} required requiredLabel={t('form.requiredShort')} error={tried ? nameProblem ?? undefined : undefined}>
            <TextInput id={`${ID}-name`} dir="auto" value={name} invalid={tried && nameProblem !== null} aria-describedby={`${ID}-name-hint`} onChange={(event) => setName(event.target.value)} />
          </FieldLabel>
          <FieldLabel label={t('lists.field.sourceUrl')} htmlFor={`${ID}-url`} hint={t('lists.field.sourceUrlHint')} error={tried ? urlProblem ?? undefined : undefined}>
            <TextInput id={`${ID}-url`} type="url" dir="ltr" value={sourceUrl} invalid={tried && urlProblem !== null} aria-describedby={`${ID}-url-hint`} onChange={(event) => setSourceUrl(event.target.value)} />
          </FieldLabel>
          <FieldLabel label={t('lists.field.sourceNote')} htmlFor={`${ID}-note`} error={tried ? noteProblem ?? undefined : undefined}>
            <Textarea id={`${ID}-note`} dir="auto" rows={2} value={sourceNote} invalid={tried && noteProblem !== null} aria-describedby={`${ID}-note-hint`} onChange={(event) => setSourceNote(event.target.value)} />
          </FieldLabel>
        </div>
      )}
      {rows && mapping && <MappingFields idPrefix={ID} header={header} targets={WATCH_TARGETS} labels={LABELS} mapping={mapping} onChange={setMapping} />}
      {rows && mapping?.name !== null && (
        <Notice tone="info">
          <span className="block">{t('lists.import.ready', { count: good.length })}</span>
          {card.length > 0 && <span className="block">{t('lists.import.cardColumns', { count: card.length })}</span>}
          {progress.length > 0 && <span className="block">{t('lists.import.progressLeftOut', { columns: progress.join(', ') })}</span>}
        </Notice>
      )}
      {good.length > 0 && (
        <div className="relative overflow-x-auto rounded-card border border-line">
          <table className="w-full text-start text-sm">
            <caption className="sr-only">{t('lists.import.preview')}</caption>
            <thead className="bg-sunken text-xs text-muted">
              <tr>{WATCH_TARGETS.map((target) => <th key={target} scope="col" className="px-2.5 py-1.5 text-start font-medium">{t(LABELS[target])}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {good.slice(0, 5).map((row, index) => (
                <tr key={index}>{WATCH_TARGETS.map((target) => <td key={target} dir="auto" className="max-w-[180px] truncate px-2.5 py-1.5">{row[target] ?? '—'}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RowProblems rows={read} />
      {tried && fileProblem && <ErrorBox message={fileProblem} />}
      <ErrorBox message={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.busy} loadingLabel={t('lists.import.importing')}>
          {list ? t('lists.import.add', { count: good.length }) : t('lists.import.create', { count: good.length })}
        </Button>
        <Button variant="secondary" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

export function ImportListDialog({ open, onClose, list = null, onDone }: ImportListDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} width="max-w-[720px]"
      title={list ? t('lists.import.addTitle', { name: list.name }) : t('lists.import.title')} description={t('lists.import.description')}>
      {open && <DialogBody list={list} onClose={onClose} onDone={onDone} />}
    </Dialog>
  );
}
