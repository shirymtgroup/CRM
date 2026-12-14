// The settings of a template, edited in place: name, owner, deal model, session size and source freshness.
// Each save goes through save_search_template; a refused value goes back and the database's reason is shown.

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEAL_MODELS } from '@ymt/domain';
import { dealModelLabel } from '@/features/leads/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { InlineEdit, PropertyList, useToast, type PropertyItem } from '@/shared/ui/index.ts';
import { updateTemplateSettings, type TemplateDetail, type TemplateSettings as Changes } from '../api.ts';
import { MAX_BATCH, MAX_FRESHNESS, MIN_BATCH, MIN_FRESHNESS, nameProblem, rangeProblem, wholeNumber } from '../criteria.ts';
import { problemText } from '../labels.ts';

export function TemplateSettings({ template }: { template: TemplateDetail }) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const people = useQuery(peopleQuery());
  const queryClient = useQueryClient();
  const number = (value: number) => format.number(value);
  const onError = (message: string) => { toast({ tone: 'error', title: message }); };

  /** Saves one setting; a refusal is thrown with the database's reason, so the field puts the old value back. */
  async function save(changes: Changes) {
    await updateTemplateSettings(template.id, changes);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['search_templates'] }), queryClient.invalidateQueries({ queryKey: ['leads', 'metrics'] })]);
  }

  const saveNumber = (field: 'default_batch' | 'freshness_days', min: number, max: number) => async (next: string | null) => {
    const problem = rangeProblem(next ?? '', min, max);
    if (problem) throw new Error(problemText(t, problem, number));
    await save({ [field]: wholeNumber(next ?? '') ?? min });
  };
  const edit = (field: string) => t('templates.editField', { field });

  const items: PropertyItem[] = [
    { key: 'name', label: t('templates.field.name'), value: (
      <InlineEdit label={edit(t('templates.field.name'))} placeholder={t('templates.add')} value={template.name} onError={onError}
        onSave={async (next) => {
          const problem = nameProblem(next ?? '');
          if (problem) throw new Error(problemText(t, problem, number));
          await save({ name: (next ?? '').trim() });
        }} />
    ) },
    { key: 'owner', label: t('templates.field.owner'), value: (
      <InlineEdit type="select" label={edit(t('templates.field.owner'))} placeholder={t('templates.noOwner')} value={template.owner_id} onError={onError}
        options={(people.data ?? []).map((person) => ({ value: person.id, label: person.display_name }))}
        display={() => template.owner?.display_name ?? t('templates.noOwner')}
        onSave={async (next) => {
          if (next === null && template.status === 'active') throw new Error(t('templates.activeNeedsOwner'));
          await save({ owner_id: next });
        }} />
    ) },
    { key: 'model', label: t('templates.field.dealModel'), value: (
      <InlineEdit type="select" label={edit(t('templates.field.dealModel'))} placeholder={t('templates.dealModelDefault')} value={template.default_deal_model} onError={onError}
        options={DEAL_MODELS.map((model) => ({ value: model, label: dealModelLabel(t, model) }))}
        onSave={async (next) => { await save({ default_deal_model: DEAL_MODELS.find((model) => model === next) ?? null }); }} />
    ) },
    { key: 'batch', label: t('templates.field.default_batch'), value: (
      <InlineEdit type="number" label={edit(t('templates.field.default_batch'))} placeholder={t('templates.add')} value={String(template.default_batch)} onError={onError}
        display={(value) => t('templates.companiesCount', { count: value })} onSave={saveNumber('default_batch', MIN_BATCH, MAX_BATCH)} />
    ) },
    { key: 'freshness', label: t('templates.field.freshness_days'), value: (
      <InlineEdit type="number" label={edit(t('templates.field.freshness_days'))} placeholder={t('templates.add')} value={String(template.freshness_days)} onError={onError}
        display={(value) => t('templates.days', { count: value })} onSave={saveNumber('freshness_days', MIN_FRESHNESS, MAX_FRESHNESS)} />
    ) },
  ];
  return <PropertyList items={items} />;
}
