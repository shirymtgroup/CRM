// SHEPHA's list, replaced as a whole from a CSV file: every row of the old list goes, the file's rows come in.

import { useState, type SubmitEvent } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, Notice } from '@/shared/ui/index.ts';
import { replaceShephaList } from '../api.ts';
import { MAX_IMPORT_ROWS, SHEPHA_TARGETS, guessMapping, readShephaRows, type Mapping, type ShephaTarget } from '../importRows.ts';
import { CsvFileFields, MappingFields, RowProblems, useCsvFile } from './CsvPicker.tsx';

const ID = 'shepha-import';
const LABELS: Record<ShephaTarget, StringKey> = {
  name: 'lists.column.name', website: 'lists.column.website', registry_number: 'lists.column.registry', note: 'lists.column.notes',
};

function DialogBody({ current, onClose, onDone }: { current: number; onClose: () => void; onDone: (count: number) => void }) {
  const { t } = useI18n();
  const format = useFormat();
  const picker = useCsvFile();
  const [mapping, setMapping] = useState<Mapping<ShephaTarget> | null>(null);
  const [mappedFile, setMappedFile] = useState<string[][] | null>(null);
  const [tried, setTried] = useState(false);
  const save = useAction(replaceShephaList, { invalidates: [['exclusions']] });

  const rows = picker.csv?.rows ?? null;
  if (rows !== mappedFile) {
    setMappedFile(rows);
    setMapping(rows ? guessMapping(rows[0] ?? [], SHEPHA_TARGETS) : null);
  }
  const read = rows && mapping && mapping.name !== null ? readShephaRows(rows, mapping) : [];
  const good = read.flatMap((row) => (row.row ? [row.row] : []));
  const problem = rows === null ? t('lists.import.chooseFile')
    : mapping?.name === null ? t('lists.import.chooseName')
      : good.length === 0 ? t('lists.import.nothing')
        : good.length > MAX_IMPORT_ROWS ? t('lists.import.tooMany', { max: MAX_IMPORT_ROWS }) : null;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setTried(true);
    if (problem) return;
    const count = await save.run(good);
    if (count !== undefined) onDone(count);
  }

  return (
    <form id={ID} noValidate className="flex flex-col gap-4" onSubmit={(event) => { void submit(event); }}>
      <Notice tone="signal" icon={TriangleAlert}>{t('lists.shepha.replaceWarning', { count: format.number(current) })}</Notice>
      <CsvFileFields idPrefix={ID} picker={picker} />
      {rows && mapping && <MappingFields idPrefix={ID} header={rows[0] ?? []} targets={SHEPHA_TARGETS} labels={LABELS} mapping={mapping} onChange={setMapping} />}
      {good.length > 0 && <Notice tone="info">{t('lists.shepha.ready', { count: format.number(good.length) })}</Notice>}
      <RowProblems rows={read} />
      {tried && problem && <ErrorBox message={problem} />}
      <ErrorBox message={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" loading={save.busy} loadingLabel={t('lists.import.importing')}>{t('lists.shepha.replace', { count: format.number(good.length) })}</Button>
        <Button variant="secondary" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

export function ShephaImportDialog({ open, current, onClose, onDone }: { open: boolean; current: number; onClose: () => void; onDone: (count: number) => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} width="max-w-[720px]" title={t('lists.shepha.importTitle')} description={t('lists.shepha.importDescription')}>
      {open && <DialogBody current={current} onClose={onClose} onDone={onDone} />}
    </Dialog>
  );
}
