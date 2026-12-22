// The settings of a template, edited in place: owner, deal model, session size and source freshness. The name is
// edited in the page's title.

import { useQuery } from '@tanstack/react-query';
import { DEAL_MODELS } from '@ymt/domain';
import { dealModelLabel } from '@/features/leads/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { InlineEdit, PropertyList, type PropertyItem } from '@/shared/ui/index.ts';
import type { TemplateDetail } from '../api.ts';
import { MAX_BATCH, MAX_FRESHNESS, MIN_BATCH, MIN_FRESHNESS } from '../criteria.ts';
import { useTemplateEdit } from '../hooks/useTemplateEdit.ts';

export function TemplateSettings({ template }: { template: TemplateDetail }) {
  const { t } = useI18n();
  const people = useQuery(peopleQuery());
  const { save, saveNumber, onError } = useTemplateEdit(template.id);
  const edit = (field: string) => t('templates.editField', { field });

  const items: PropertyItem[] = [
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
