// A company added to YMT's excluded list by hand: no search will suggest it again (rule R-EXC-01).

import { useId, useState, type SubmitEvent } from 'react';
import { normalizeDomain } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, TextInput, Textarea } from '@/shared/ui/index.ts';
import { excludeCompany, type ExcludeInput } from '../api.ts';

const ID = 'exclude-company';
const MAX = { name: 200, website: 300, category: 100, reason: 500 } as const;

interface ExcludeDialogProps {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  /** Categories already used, offered while typing. */
  categories: readonly string[];
}

function DialogBody({ onClose, onDone, categories }: Omit<ExcludeDialogProps, 'open'>) {
  const { t } = useI18n();
  const listId = useId();
  const [values, setValues] = useState({ name: '', website: '', category: '', reason: '' });
  const [tried, setTried] = useState(false);
  const save = useAction((input: ExcludeInput) => excludeCompany(input), { invalidates: [['exclusions'], ['companies'], ['watch_lists', 'detail']] });

  const problems: Partial<Record<keyof typeof values, string>> = {};
  if (values.name.trim() === '') problems.name = t('form.required');
  for (const field of Object.keys(MAX) as (keyof typeof MAX)[]) {
    if (values[field].trim().length > MAX[field]) problems[field] = t('lists.problem.tooLong', { max: MAX[field] });
  }
  if (!problems.website && values.website.trim() !== '' && normalizeDomain(values.website) === null) problems.website = t('lists.problem.website');
  const errorOf = (field: keyof typeof values) => (tried ? problems[field] : undefined);
  const set = (field: keyof typeof values) => (value: string) => setValues({ ...values, [field]: value });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    const saved = await save.run({
      name: values.name.trim(), website: values.website.trim() || null, category: values.category.trim() || null, reason: values.reason.trim() || null,
    });
    if (saved) onDone();
  }

  const field = (key: keyof typeof values, label: string, input: 'text' | 'url' | 'area', extra: { hint?: string; list?: string } = {}) => {
    const common = { id: `${ID}-${key}`, value: values[key], invalid: errorOf(key) !== undefined, 'aria-describedby': `${ID}-${key}-hint` };
    return (
      <FieldLabel label={label} htmlFor={common.id} required={key === 'name'} requiredLabel={t('form.requiredShort')} hint={extra.hint} error={errorOf(key)}>
        {input === 'area'
          ? <Textarea {...common} dir="auto" rows={2} onChange={(event) => set(key)(event.target.value)} />
          : <TextInput {...common} type={input} dir={input === 'url' ? 'ltr' : 'auto'} list={extra.list} onChange={(event) => set(key)(event.target.value)} />}
      </FieldLabel>
    );
  };

  return (
    <form id={ID} noValidate className="flex flex-col gap-3" onSubmit={(event) => { void submit(event); }}>
      {field('name', t('lists.column.name'), 'text')}
      {field('website', t('lists.column.website'), 'url', { hint: t('lists.excluded.websiteHint') })}
      {field('category', t('lists.column.category'), 'text', { hint: t('lists.excluded.categoryHint'), list: listId })}
      <datalist id={listId}>{categories.map((category) => <option key={category} value={category} />)}</datalist>
      {field('reason', t('lists.column.reason'), 'area')}
      <ErrorBox message={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.busy} loadingLabel={t('common.saving')}>{t('lists.excluded.add')}</Button>
        <Button variant="secondary" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

export function ExcludeDialog({ open, onClose, onDone, categories }: ExcludeDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={t('lists.excluded.addTitle')} description={t('lists.excluded.addDescription')}>
      {open && <DialogBody onClose={onClose} onDone={onDone} categories={categories} />}
    </Dialog>
  );
}
