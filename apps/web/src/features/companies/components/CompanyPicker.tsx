// Chooses one company in a form: type part of its name and pick it from the matches. Before anything is typed it can
// offer the companies the person most likely means.

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useDebounced } from '@/shared/lib/useDebounced.ts';
import { Button, ErrorBox, TextInput } from '@/shared/ui/index.ts';
import { searchCompanies, type CompanyChoice } from '../api.ts';

const MIN_LENGTH = 2;

interface CompanyPickerProps {
  /** The id of the search field, for its label. */
  id: string;
  value: CompanyChoice | null;
  onChange: (company: CompanyChoice | null) => void;
  /** Offered while the field is empty. */
  suggestions?: readonly CompanyChoice[];
  invalid?: boolean;
}

export function CompanyPicker({ id, value, onChange, suggestions = [], invalid }: CompanyPickerProps) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const term = useDebounced(text.trim());
  const searching = term.length >= MIN_LENGTH;
  const found = useQuery({ queryKey: ['companies', 'search', term], queryFn: () => searchCompanies(term), enabled: searching });

  if (value !== null) {
    return (
      <div id={id} className="flex min-h-9 items-center gap-2 text-sm">
        <Building2 aria-hidden="true" size={16} className="shrink-0 text-subtle" />
        <bdi className="min-w-0 truncate font-semibold">{value.name}</bdi>
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>{t('meetings.form.changeCompany')}</Button>
      </div>
    );
  }

  const choices = searching ? found.data : suggestions;
  return (
    <div className="flex flex-col gap-1.5">
      <TextInput id={id} data-autofocus dir="auto" autoComplete="off" value={text} invalid={invalid} placeholder={t('meetings.form.companySearch')}
        onChange={(event) => setText(event.target.value)} />
      <ErrorBox message={searching ? found.error?.message : null} />
      {searching && choices?.length === 0 && <p role="status" className="text-xs text-subtle">{t('meetings.form.noCompany')}</p>}
      {choices !== undefined && choices.length > 0 && (
        <ul aria-label={t('meetings.form.companyResults')} className="relative max-h-40 divide-y divide-line overflow-auto rounded-control border border-line">
          {choices.map((company) => (
            <li key={company.id}>
              <button type="button" className="min-h-9 w-full px-2.5 py-1.5 text-start text-sm hover:bg-sunken" onClick={() => onChange(company)}><bdi>{company.name}</bdi></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
