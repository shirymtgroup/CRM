// A new search template: code and name, the settings, then the same four criteria sections as the template page.
// The one long form of the app. The template starts paused (rule R-TPL-09) with version 1, "Initial version".

import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DEAL_MODELS } from '@ymt/domain';
import { dealModelLabel, offeringsQuery } from '@/features/leads/index.ts';
import { useProfile } from '@/features/auth/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, ErrorBox, FieldLabel, PageBody, PageHeader, Select, TextInput, useToast } from '@/shared/ui/index.ts';
import { createTemplate, type DealModelValue } from '../api.ts';
import {
  EMPTY_CRITERIA, MAX_BATCH, MAX_FRESHNESS, MIN_BATCH, MIN_FRESHNESS, SECTION_KEYS, codeProblem, criteriaProblems, fromDraft, nameProblem, rangeProblem,
  toDraft, wholeNumber, type CriteriaDraft, type Problem,
} from '../criteria.ts';
import { problemText } from '../labels.ts';
import { CriteriaFields } from '../components/CriteriaFields.tsx';
import { SECTION_HINTS, SECTION_TITLES } from '../components/CriteriaSections.tsx';

const ID = 'new-template';
type SettingField = 'code' | 'name' | 'default_batch' | 'freshness_days';

export function NewTemplatePage() {
  const { t } = useI18n();
  const format = useFormat();
  const navigate = useNavigate();
  const toast = useToast();
  const profile = useProfile();
  const people = useQuery(peopleQuery());
  const offerings = useQuery(offeringsQuery());
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [ownerId, setOwnerId] = useState(profile.id);
  const [batch, setBatch] = useState(String(MIN_BATCH));
  const [freshness, setFreshness] = useState('183');
  const [model, setModel] = useState<DealModelValue | ''>('');
  const [draft, setDraft] = useState<CriteriaDraft>(() => toDraft(EMPTY_CRITERIA));
  const [tried, setTried] = useState(false);
  const create = useAction(createTemplate, { invalidates: [['search_templates'], ['leads', 'metrics']] });

  const settingProblems: Partial<Record<SettingField, Problem>> = {};
  const codeIssue = codeProblem(code);
  if (codeIssue) settingProblems.code = codeIssue;
  const nameIssue = nameProblem(name);
  if (nameIssue) settingProblems.name = nameIssue;
  const batchIssue = rangeProblem(batch, MIN_BATCH, MAX_BATCH);
  if (batchIssue) settingProblems.default_batch = batchIssue;
  const freshIssue = rangeProblem(freshness, MIN_FRESHNESS, MAX_FRESHNESS);
  if (freshIssue) settingProblems.freshness_days = freshIssue;
  const problems = criteriaProblems(draft);
  const count = Object.keys(settingProblems).length + Object.keys(problems).length;
  const number = (value: number) => format.number(value);
  const errorOf = (field: SettingField) => {
    const problem = settingProblems[field];
    return tried && problem ? problemText(t, problem, number) : undefined;
  };

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setTried(true);
    if (count > 0) {
      document.querySelector<HTMLElement>(`#${ID} [aria-invalid="true"]`)?.focus();
      return;
    }
    const template = await create.run({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      owner_id: ownerId === '' ? null : ownerId,
      default_batch: wholeNumber(batch) ?? MIN_BATCH,
      freshness_days: wholeNumber(freshness) ?? 183,
      default_deal_model: model === '' ? null : model,
    }, fromDraft(draft));
    if (!template) return;
    toast({ tone: 'success', title: t('templates.created', { code: template.code }) });
    void navigate(`/search/${template.id}`);
  }

  const settingField = (field: SettingField, value: string, onChange: (next: string) => void, options: { hint?: string; ltr?: boolean; required?: boolean } = {}) => (
    <FieldLabel label={t(`templates.field.${field}`)} htmlFor={`${ID}-${field}`} required={options.required ?? true} requiredLabel={t('form.requiredShort')}
      hint={options.hint} error={errorOf(field)}>
      <TextInput id={`${ID}-${field}`} value={value} dir={options.ltr ? 'ltr' : 'auto'} invalid={errorOf(field) !== undefined} aria-required
        aria-describedby={`${ID}-${field}-hint`} onChange={(event) => onChange(event.target.value)} />
    </FieldLabel>
  );

  return (
    <PageBody>
      <PageHeader title={t('templates.new')} breadcrumb={[{ label: t('nav.searchTemplates'), to: '/search' }]} />
      <form id={ID} noValidate className="flex flex-col gap-6" onSubmit={(event) => { void submit(event); }}>
        <p className="text-sm text-muted">{t('templates.newHint')}</p>
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {settingField('code', code, (next) => setCode(next.toUpperCase()), { hint: t('templates.help.code'), ltr: true })}
          {settingField('name', name, setName)}
          <FieldLabel label={t('templates.field.owner')} htmlFor={`${ID}-owner`} hint={t('templates.help.owner')}>
            <Select id={`${ID}-owner`} value={ownerId} aria-describedby={`${ID}-owner-hint`} onChange={(event) => setOwnerId(event.target.value)}>
              <option value="">{t('templates.noOwner')}</option>
              {(people.data ?? []).map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}
            </Select>
          </FieldLabel>
          <FieldLabel label={t('templates.field.dealModel')} htmlFor={`${ID}-model`} hint={t('templates.help.dealModel')}>
            <Select id={`${ID}-model`} value={model} aria-describedby={`${ID}-model-hint`}
              onChange={(event) => setModel(DEAL_MODELS.find((item) => item === event.target.value) ?? '')}>
              <option value="">{t('templates.dealModelDefault')}</option>
              {DEAL_MODELS.map((item) => <option key={item} value={item}>{dealModelLabel(t, item)}</option>)}
            </Select>
          </FieldLabel>
          {settingField('default_batch', batch, setBatch, { hint: t('templates.help.batch', { min: MIN_BATCH, max: MAX_BATCH }), ltr: true })}
          {settingField('freshness_days', freshness, setFreshness, { hint: t('templates.help.freshness', { min: MIN_FRESHNESS, max: number(MAX_FRESHNESS) }), ltr: true })}
        </section>
        {SECTION_KEYS.map((section) => (
          <section key={section} className="border-t border-line pt-4" aria-labelledby={`${ID}-${section}-title`}>
            <h2 id={`${ID}-${section}-title`} className="text-md font-semibold">{t(SECTION_TITLES[section])}</h2>
            <p className="mb-3 mt-1 text-sm text-muted">{t(SECTION_HINTS[section])}</p>
            <CriteriaFields section={section} draft={draft} onChange={setDraft} problems={problems} showProblems={tried} offerings={offerings.data ?? []} idPrefix={ID} />
          </section>
        ))}
        {tried && count > 0 && <ErrorBox message={t('templates.fixFirst', { count })} />}
        <ErrorBox message={create.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={create.busy} loadingLabel={t('common.saving')}>{t('templates.create')}</Button>
          <Button variant="secondary" offlineOk onClick={() => { void navigate('/search'); }}>{t('common.cancel')}</Button>
        </div>
      </form>
    </PageBody>
  );
}
