// The fields of one criteria section, used in place on the template page and in the new-template form. Lists are one
// item per line; need types, sectors and offerings are checkbox groups (no sector ticked = any sector). Each field
// shows its problem (from criteriaProblems) under it; long texts count their characters.

import { useId, type ReactNode } from 'react';
import { NEED_TYPES } from '@ymt/domain';
import type { Offering } from '@/features/leads/index.ts';
import { needTypeLabel } from '@/features/leads/index.ts';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { Checkbox, FieldLabel, TextInput, Textarea } from '@/shared/ui/index.ts';
import {
  CHOOSABLE_SECTORS, LIMITS, SECTIONS, type CriteriaDraft, type CriteriaField, type ListField, type NumberField, type Problems, type SectionKey,
  type TextField,
} from '../criteria.ts';
import { problemText, sectorLabel } from '../labels.ts';

export const FIELD_LABELS: Record<CriteriaField, StringKey> = {
  target_countries: 'templates.field.target_countries',
  need_types: 'templates.field.need_types',
  extra_needs: 'templates.field.extra_needs',
  accept_rule: 'templates.field.accept_rule',
  false_positives: 'templates.field.false_positives',
  employees_min: 'templates.field.employees_min',
  employees_max: 'templates.field.employees_max',
  revenue_min_usd: 'templates.field.revenue_min_usd',
  revenue_max_usd: 'templates.field.revenue_max_usd',
  revenue_floor_usd: 'templates.field.revenue_floor_usd',
  sectors: 'templates.field.sectors',
  extra_sectors: 'templates.field.extra_sectors',
  search_terms: 'templates.field.search_terms',
  exclusions: 'templates.field.exclusions',
  instructions: 'templates.field.instructions',
  proposed_service: 'templates.field.proposed_service',
  service_codes: 'templates.field.service_codes',
};

const HELP: Partial<Record<CriteriaField, StringKey>> = {
  target_countries: 'templates.help.onePerLine',
  extra_needs: 'templates.help.extraNeeds',
  accept_rule: 'templates.help.acceptRule',
  false_positives: 'templates.help.falsePositives',
  employees_min: 'templates.help.employees',
  revenue_min_usd: 'templates.help.revenue',
  revenue_floor_usd: 'templates.help.floor',
  sectors: 'templates.help.sectors',
  extra_sectors: 'templates.help.onePerLine',
  search_terms: 'templates.help.searchTerms',
  exclusions: 'templates.help.exclusions',
  instructions: 'templates.help.instructions',
  proposed_service: 'templates.help.proposedService',
  service_codes: 'templates.help.serviceCodes',
};

const REQUIRED: readonly CriteriaField[] = ['target_countries', 'accept_rule', 'proposed_service'];
const ROWS: Partial<Record<CriteriaField, number>> = { accept_rule: 4, false_positives: 4, instructions: 10, extra_needs: 3, search_terms: 4, exclusions: 4 };
/** Texts this long show a running count under the field. */
const COUNTER_FROM = 1000;

interface CriteriaFieldsProps {
  section: SectionKey;
  draft: CriteriaDraft;
  onChange: (next: CriteriaDraft) => void;
  problems: Problems;
  /** Shown only after the person tried to save, so a half-typed field is not called wrong. */
  showProblems: boolean;
  offerings: readonly Offering[];
  /** Prefix of the field ids, unique on the page. */
  idPrefix: string;
}

const toggle = <Value extends string>(list: readonly Value[], value: Value, on: boolean): Value[] => (on ? [...list, value] : list.filter((item) => item !== value));

function CheckGroup({ legend, hint, error, children }: { legend: string; hint?: string; error?: string; children: ReactNode }) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-1.5 md:col-span-2" aria-describedby={error || hint ? `${id}-hint` : undefined}>
      <legend className="mb-1 text-xs font-medium text-muted">{legend}</legend>
      <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">{children}</div>
      {(error || hint) && <p id={`${id}-hint`} className={`text-xs ${error ? 'text-danger-fg' : 'text-subtle'}`}>{error ?? hint}</p>}
    </fieldset>
  );
}

function Check({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
      <Checkbox checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function CriteriaFields({ section, draft, onChange, problems, showProblems, offerings, idPrefix }: CriteriaFieldsProps) {
  const { t, language } = useI18n();
  const format = useFormat();
  const number = (value: number) => format.number(value);
  const errorOf = (field: CriteriaField) => {
    const problem = problems[field];
    return showProblems && problem ? problemText(t, problem, number) : undefined;
  };
  const set = <Field extends CriteriaField>(field: Field, value: CriteriaDraft[Field]) => onChange({ ...draft, [field]: value });

  const textField = (field: ListField | NumberField | TextField) => {
    const id = `${idPrefix}-${field}`;
    const error = errorOf(field);
    const help = HELP[field];
    const limit = field in LIMITS ? LIMITS[field as keyof typeof LIMITS] : null;
    const max = limit !== null && 'max' in limit ? limit.max : undefined;
    const counter = max !== undefined && max >= COUNTER_FROM
      ? t('templates.counter', { count: number(draft[field].trim().length), max: number(max) }) : null;
    const hint = [help ? t(help) : null, counter].filter(Boolean).join(' · ') || undefined;
    const isNumber = field.endsWith('_min') || field.endsWith('_max') || field.endsWith('_usd');
    const isLong = !isNumber && field !== 'proposed_service';
    const common = {
      id,
      value: draft[field],
      invalid: error !== undefined,
      'aria-required': REQUIRED.includes(field) ? true : undefined,
      'aria-describedby': error || hint ? `${id}-hint` : undefined,
    };
    return (
      <FieldLabel key={field} label={t(FIELD_LABELS[field])} htmlFor={id} required={REQUIRED.includes(field)} requiredLabel={t('form.requiredShort')}
        hint={hint} error={error} className={isLong ? 'md:col-span-2' : ''}>
        {isLong
          ? <Textarea {...common} dir="auto" rows={ROWS[field] ?? 2} onChange={(event) => set(field, event.target.value)} />
          : <TextInput {...common} dir={isNumber ? 'ltr' : 'auto'} inputMode={isNumber ? 'numeric' : undefined} onChange={(event) => set(field, event.target.value)} />}
      </FieldLabel>
    );
  };

  const fields = SECTIONS[section].map((field: CriteriaField) => {
    if (field === 'need_types') {
      return (
        <CheckGroup key={field} legend={t(FIELD_LABELS.need_types)} error={errorOf('need_types')} hint={t('templates.help.needTypes')}>
          {NEED_TYPES.map((need) => (
            <Check key={need} label={needTypeLabel(t, need)} checked={draft.need_types.includes(need)} onChange={(on) => set('need_types', toggle(draft.need_types, need, on))} />
          ))}
        </CheckGroup>
      );
    }
    if (field === 'sectors') {
      return (
        <CheckGroup key={field} legend={t(FIELD_LABELS.sectors)} hint={t('templates.help.sectors')}>
          {CHOOSABLE_SECTORS.map((sector) => (
            <Check key={sector} label={sectorLabel(t, sector)} checked={draft.sectors.includes(sector)} onChange={(on) => set('sectors', toggle(draft.sectors, sector, on))} />
          ))}
        </CheckGroup>
      );
    }
    if (field === 'service_codes') {
      const known = new Set(offerings.map((offering) => offering.code));
      const unknown = draft.service_codes.filter((code) => !known.has(code));
      return (
        <CheckGroup key={field} legend={t(FIELD_LABELS.service_codes)} error={errorOf('service_codes')} hint={t('templates.help.serviceCodes')}>
          {offerings.map((offering) => (
            <Check key={offering.code} checked={draft.service_codes.includes(offering.code)} onChange={(on) => set('service_codes', toggle(draft.service_codes, offering.code, on))}
              label={<><bdi dir="ltr" className="font-medium">{offering.code}</bdi> · {language === 'he' ? offering.name_he : offering.name_en}</>} />
          ))}
          {unknown.map((code) => (
            <Check key={code} checked onChange={() => set('service_codes', toggle(draft.service_codes, code, false))} label={<bdi dir="ltr">{code}</bdi>} />
          ))}
        </CheckGroup>
      );
    }
    return textField(field);
  });

  return <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{fields}</div>;
}
