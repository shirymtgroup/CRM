// The criteria of the current version as four read-first blocks (What to look for · Which companies · How to search ·
// What YMT offers), each with its own Edit. Edit turns that block into fields in place; edits in several blocks are
// saved together as one new version, with a one-line change note (rule R-TPL-08).

import { useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { needTypeLabel, type Offering } from '@/features/leads/index.ts';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Badge, Button, ErrorBox, FieldLabel, TextInput, useToast } from '@/shared/ui/index.ts';
import { saveCriteriaVersion } from '../api.ts';
import {
  SECTION_KEYS, SECTIONS, changeNoteProblem, criteriaProblems, fromDraft, sectionsWithProblems, toDraft, type Criteria, type CriteriaDraft, type CriteriaField,
  type SectionKey,
} from '../criteria.ts';
import { problemText, sectorLabel } from '../labels.ts';
import { CriteriaFields, FIELD_LABELS } from './CriteriaFields.tsx';

export const SECTION_TITLES: Record<SectionKey, StringKey> = {
  what: 'templates.section.what',
  company: 'templates.section.company',
  search: 'templates.section.search',
  offer: 'templates.section.offer',
};
export const SECTION_HINTS: Record<SectionKey, StringKey> = {
  what: 'templates.section.whatHint',
  company: 'templates.section.companyHint',
  search: 'templates.section.searchHint',
  offer: 'templates.section.offerHint',
};

/** The tags of a list, at most `max`, then "+N". */
function Tags({ items, max = 12 }: { items: readonly string[]; max?: number }) {
  const { t } = useI18n();
  if (items.length === 0) return <span className="text-subtle">{t('templates.none')}</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.slice(0, max).map((item) => <Badge key={item}><bdi>{item}</bdi></Badge>)}
      {items.length > max && <span className="text-xs text-subtle">+{items.length - max}</span>}
    </span>
  );
}

/** A long text clamped to three lines with "more". */
function LongText({ text }: { text: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (text === '') return <span className="text-subtle">{t('templates.none')}</span>;
  const long = text.length > 240 || text.split('\n').length > 3;
  return (
    <span className="block">
      <span dir="auto" className={`block whitespace-pre-wrap ${open || !long ? '' : 'line-clamp-3'}`}>{text}</span>
      {long && (
        <button type="button" className="mt-1 text-xs font-medium text-link hover:underline" onClick={() => setOpen(!open)}>
          {open ? t('templates.less') : t('templates.more')}
        </button>
      )}
    </span>
  );
}

/** The value of one criterion as the page shows it. */
export function useCriterionValue() {
  const { t, language } = useI18n();
  const format = useFormat();
  const range = (min: number | null, max: number | null, money: boolean) => {
    if (min === null && max === null) return t('templates.anySize');
    const show = (value: number) => (money ? format.usd(value) : format.number(value));
    return <bdi dir="ltr" className="tabular">{min === null ? '0' : show(min)}–{max === null ? '∞' : show(max)}</bdi>;
  };
  return (criteria: Criteria, field: CriteriaField, offerings: readonly Offering[]): ReactNode => {
    switch (field) {
      case 'need_types': return <Tags items={criteria.need_types.map((need) => needTypeLabel(t, need))} />;
      case 'sectors': return criteria.sectors.length === 0 ? t('templates.anySector') : <Tags items={criteria.sectors.map((sector) => sectorLabel(t, sector))} />;
      case 'service_codes': {
        const names = new Map(offerings.map((offering) => [offering.code, language === 'he' ? offering.name_he : offering.name_en]));
        return <Tags items={criteria.service_codes.map((code) => (names.has(code) ? `${code} · ${names.get(code) ?? ''}` : code))} />;
      }
      case 'employees_min': return range(criteria.employees_min, criteria.employees_max, false);
      case 'revenue_min_usd': return range(criteria.revenue_min_usd, criteria.revenue_max_usd, true);
      case 'revenue_floor_usd': return criteria.revenue_floor_usd === null ? t('templates.none') : <bdi className="tabular">{format.usd(criteria.revenue_floor_usd)}</bdi>;
      case 'accept_rule':
      case 'instructions':
      case 'proposed_service': return <LongText text={criteria[field]} />;
      case 'search_terms': return <Tags items={criteria.search_terms} max={8} />;
      case 'employees_max':
      case 'revenue_max_usd': return null;
      case 'target_countries':
      case 'false_positives':
      case 'exclusions':
      case 'extra_needs':
      case 'extra_sectors': return <Tags items={criteria[field]} />;
    }
  };
}

/** The rows a block shows: the max of a range is shown with its min. */
export const VIEW_FIELDS = (section: SectionKey): CriteriaField[] => SECTIONS[section].filter((field: CriteriaField) => field !== 'employees_max' && field !== 'revenue_max_usd');
const VIEW_LABELS: Partial<Record<CriteriaField, StringKey>> = { employees_min: 'templates.view.employees', revenue_min_usd: 'templates.view.revenue' };

/** Nobody set this criterion, so a search is not limited by it. */
function isUnset(criteria: Criteria, field: CriteriaField): boolean {
  const value = criteria[field];
  if (field === 'employees_min') return criteria.employees_min === null && criteria.employees_max === null;
  if (field === 'revenue_min_usd') return criteria.revenue_min_usd === null && criteria.revenue_max_usd === null;
  return value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

/** One block read-only: label (150px) and value per row; what is not set is named in one quiet line under them. */
export function CriteriaBlock({ section, criteria, offerings, actions }: { section: SectionKey; criteria: Criteria; offerings: readonly Offering[]; actions?: ReactNode }) {
  const { t } = useI18n();
  const valueOf = useCriterionValue();
  const labelOf = (field: CriteriaField) => t(VIEW_LABELS[field] ?? FIELD_LABELS[field]);
  const unset = VIEW_FIELDS(section).filter((field) => isUnset(criteria, field));
  return (
    <section className="rounded-card border border-line" aria-label={t(SECTION_TITLES[section])}>
      <header className="flex min-h-11 items-center gap-2 border-b border-line px-3.5 py-2">
        <h3 className="flex-1 text-sm font-semibold">{t(SECTION_TITLES[section])}</h3>
        {actions}
      </header>
      <dl className="divide-y divide-line">
        {VIEW_FIELDS(section).filter((field) => !unset.includes(field)).map((field) => (
          <div key={field} className="grid grid-cols-1 gap-0.5 px-3.5 py-2.5 text-sm md:grid-cols-[150px_minmax(0,1fr)] md:gap-3">
            <dt className="text-subtle">{labelOf(field)}</dt>
            <dd className="min-w-0">{valueOf(criteria, field, offerings)}</dd>
          </div>
        ))}
      </dl>
      {unset.length > 0 && <p className="px-3.5 py-2.5 text-xs text-subtle [dl:not(:empty)+&]:border-t [dl:not(:empty)+&]:border-line">{t('templates.notSet', { list: unset.map(labelOf).join(' · ') })}</p>}
    </section>
  );
}

interface CriteriaSectionsProps {
  templateId: number;
  version: number;
  criteria: Criteria;
  offerings: readonly Offering[];
}

export function CriteriaSections({ templateId, version, criteria, offerings }: CriteriaSectionsProps) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const [editing, setEditing] = useState<ReadonlySet<SectionKey>>(new Set());
  const [draft, setDraft] = useState<CriteriaDraft>(() => toDraft(criteria));
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const save = useAction((next: Criteria, changeNote: string) => saveCriteriaVersion(templateId, next, changeNote), {
    invalidates: [['search_templates'], ['search_sessions', 'template', templateId]],
  });

  const problems = criteriaProblems(draft);
  const noteProblem = changeNoteProblem(note);
  const number = (value: number) => format.number(value);

  function startEditing(section: SectionKey) {
    if (editing.size === 0) setDraft(toDraft(criteria));
    setEditing(new Set([...editing, section]));
  }

  function cancel() {
    setEditing(new Set());
    setDraft(toDraft(criteria));
    setNote('');
    setTried(false);
    save.clearError();
  }

  async function submit() {
    setTried(true);
    const broken = sectionsWithProblems(problems);
    if (broken.length > 0) {
      // A problem in a block that is not open opens it, so the person sees it.
      setEditing(new Set([...editing, ...broken]));
      return;
    }
    if (noteProblem) {
      document.getElementById(`criteria-note-${templateId}`)?.focus();
      return;
    }
    const saved = await save.run(fromDraft(draft), note);
    if (!saved) return;
    toast({ tone: 'success', title: t('templates.versionSaved', { version: version + 1 }) });
    setEditing(new Set());
    setNote('');
    setTried(false);
  }

  return (
    <div className="flex flex-col gap-4">
      {SECTION_KEYS.map((section) => (editing.has(section)
        ? (
          <section key={section} className="rounded-card border border-primary-line" aria-label={t(SECTION_TITLES[section])}>
            <header className="flex min-h-11 items-center gap-2 border-b border-line px-3.5 py-2">
              <h3 className="flex-1 text-sm font-semibold">{t(SECTION_TITLES[section])}</h3>
            </header>
            <div className="p-3.5">
              <p className="mb-3 text-xs text-muted">{t(SECTION_HINTS[section])}</p>
              <CriteriaFields section={section} draft={draft} onChange={setDraft} problems={problems} showProblems={tried} offerings={offerings} idPrefix={`criteria-${templateId}`} />
            </div>
          </section>
        )
        : (
          <CriteriaBlock key={section} section={section} criteria={criteria} offerings={offerings}
            actions={<Button variant="ghost" size="sm" icon={Pencil} onClick={() => startEditing(section)}
              aria-label={t('templates.editSection', { section: t(SECTION_TITLES[section]) })}>{t('templates.edit')}</Button>} />
        )))}
      {editing.size > 0 && (
        <form
          className="sticky bottom-0 z-10 flex flex-col gap-3 rounded-card border border-line bg-surface p-3.5 shadow-e2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <FieldLabel label={t('templates.changeNote')} htmlFor={`criteria-note-${templateId}`} required requiredLabel={t('form.requiredShort')}
            hint={t('templates.changeNoteHint', { version: version + 1 })} error={tried && noteProblem ? problemText(t, noteProblem, number) : undefined}>
            <TextInput id={`criteria-note-${templateId}`} dir="auto" value={note} invalid={tried && noteProblem !== undefined}
              aria-describedby={`criteria-note-${templateId}-hint`} onChange={(event) => setNote(event.target.value)} />
          </FieldLabel>
          {tried && sectionsWithProblems(problems).length > 0 && <ErrorBox message={t('templates.fixFirst', { count: Object.keys(problems).length })} />}
          <ErrorBox message={save.error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.busy} loadingLabel={t('common.saving')}>{t('templates.saveVersion', { version: version + 1 })}</Button>
            <Button variant="secondary" offlineOk onClick={cancel}>{t('common.cancel')}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
