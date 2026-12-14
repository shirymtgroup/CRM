// The parts shared by the two imports: choosing a CSV file and its encoding, which column is which, and the rows
// that cannot go in. Excel files are not read: save the sheet as CSV first.

import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { CSV_ENCODINGS, parseCsv, readTextFile, type CsvEncoding } from '@/shared/lib/csv.ts';
import { FieldLabel, Notice, Select } from '@/shared/ui/index.ts';
import type { Mapping, ReadRow, RowProblem } from '../importRows.ts';

export interface CsvFile {
  name: string;
  rows: string[][];
}

/** The chosen file, read again when the encoding changes. */
export function useCsvFile() {
  const [file, setFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState<CsvEncoding>('utf-8');
  const [csv, setCsv] = useState<CsvFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function read(next: File | null, nextEncoding: CsvEncoding) {
    setFile(next);
    setEncoding(nextEncoding);
    setError(null);
    if (!next) {
      setCsv(null);
      return;
    }
    try {
      setCsv({ name: next.name, rows: parseCsv(await readTextFile(next, nextEncoding)) });
    } catch (caught) {
      setCsv(null);
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return {
    file, encoding, csv, error,
    choose: (next: File | null) => read(next, encoding),
    changeEncoding: (next: CsvEncoding) => read(file, next),
    reset: () => { void read(null, 'utf-8'); },
  };
}

const ENCODING_LABELS: Record<CsvEncoding, StringKey> = { 'utf-8': 'lists.import.utf8', 'windows-1255': 'lists.import.windows1255' };

export function CsvFileFields({ idPrefix, picker }: { idPrefix: string; picker: ReturnType<typeof useCsvFile> }) {
  const { t } = useI18n();
  const isExcel = picker.file !== null && /\.xlsx?$/i.test(picker.file.name);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
      <FieldLabel label={t('lists.import.file')} htmlFor={`${idPrefix}-file`} required requiredLabel={t('form.requiredShort')}
        hint={t('lists.import.fileHint')} error={isExcel ? t('lists.import.excel') : picker.error ?? undefined}>
        <input id={`${idPrefix}-file`} type="file" accept=".csv,text/csv,.txt" aria-describedby={`${idPrefix}-file-hint`}
          className="text-sm file:me-3 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-2.5 file:py-1 file:text-sm"
          onChange={(event) => { void picker.choose(event.target.files?.[0] ?? null); }} />
      </FieldLabel>
      <FieldLabel label={t('lists.import.encoding')} htmlFor={`${idPrefix}-encoding`} hint={t('lists.import.encodingHint')}>
        <Select id={`${idPrefix}-encoding`} value={picker.encoding} aria-describedby={`${idPrefix}-encoding-hint`}
          onChange={(event) => { void picker.changeEncoding(CSV_ENCODINGS.find((item) => item === event.target.value) ?? 'utf-8'); }}>
          {CSV_ENCODINGS.map((item) => <option key={item} value={item}>{t(ENCODING_LABELS[item])}</option>)}
        </Select>
      </FieldLabel>
    </div>
  );
}

interface MappingFieldsProps<Target extends string> {
  idPrefix: string;
  header: readonly string[];
  targets: readonly Target[];
  labels: Record<Target, StringKey>;
  mapping: Mapping<Target>;
  onChange: (next: Mapping<Target>) => void;
}

export function MappingFields<Target extends string>({ idPrefix, header, targets, labels, mapping, onChange }: MappingFieldsProps<Target>) {
  const { t } = useI18n();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold">{t('lists.import.columns')}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {targets.map((target) => (
          <FieldLabel key={target} label={t(labels[target])} htmlFor={`${idPrefix}-${target}`} required={target === 'name'} requiredLabel={t('form.requiredShort')}>
            <Select id={`${idPrefix}-${target}`} value={mapping[target] === null ? '' : String(mapping[target])}
              onChange={(event) => onChange({ ...mapping, [target]: event.target.value === '' ? null : Number(event.target.value) })}>
              <option value="">{t('lists.import.noColumn')}</option>
              {header.map((title, index) => <option key={`${title}-${index}`} value={index}>{title.trim() || t('lists.import.columnNumber', { number: index + 1 })}</option>)}
            </Select>
          </FieldLabel>
        ))}
      </div>
    </fieldset>
  );
}

export function useRowProblemText() {
  const { t } = useI18n();
  const format = useFormat();
  return (problem: RowProblem): string => {
    switch (problem.problem) {
      case 'noName': return t('lists.import.problem.noName');
      case 'website': return t('lists.import.problem.website', { value: problem.value });
      case 'tooLong': return t('lists.import.problem.tooLong', { field: problem.field, max: format.number(problem.max) });
    }
  };
}

/** The rows that cannot go in, with their line in the file (the first ten, then how many more). */
export function RowProblems<Row>({ rows }: { rows: readonly ReadRow<Row>[] }) {
  const { t } = useI18n();
  const text = useRowProblemText();
  const bad = rows.filter((row) => row.problem !== null);
  if (bad.length === 0) return null;
  return (
    <Notice tone="signal" icon={TriangleAlert}>
      <span role="status" className="block">
        <span className="block font-semibold">{t('lists.import.badRows', { count: bad.length })}</span>
        <ul className="mt-1 list-disc ps-5">
          {bad.slice(0, 10).map((row) => <li key={row.line}>{t('lists.import.line', { line: row.line })}: {row.problem ? text(row.problem) : ''}</li>)}
        </ul>
        {bad.length > 10 && <span className="block">{t('lists.import.moreBad', { count: bad.length - 10 })}</span>}
      </span>
    </Notice>
  );
}
