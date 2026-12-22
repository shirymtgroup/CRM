// Settings › Outreach (/settings/outreach): the business rules of outreach (company name, when a lead is stale, how
// many follow-ups and after how many days), the outreach rules (cleared countries, the opt-out sentence in Hebrew and
// English) and the follow-up texts per language. The database checks every value again (rules R-SET-01, R-ORS-01,
// R-ORS-02, R-FUP-11, R-FUP-14).

import { useId, useState, type SubmitEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, TriangleAlert, X } from 'lucide-react';
import { LANGUAGES, type Language } from '@ymt/domain';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import {
  Badge, Button, Card, ErrorBox, FieldLabel, IconButton, Loaded, Notice, PageBody, PageHeader, Select, SkeletonRows, TextInput, Textarea, useToast,
} from '@/shared/ui/index.ts';
import {
  SETTING_LIMITS, messageTemplatesQuery, outreachSettingsQuery, saveMessageTemplate, saveOutreachSettings, type MessageTemplate, type OutreachSettings,
} from '../api.ts';
import { useOutreachAction } from '../hooks/useOutreachAction.ts';
import { languageLabel } from '../labels.ts';
import { FOLLOWUP_PLACEHOLDERS, unknownPlaceholders } from '../text.ts';

interface RulesDraft {
  company_name: string;
  stale_days: string;
  max_followups: string;
  followup_after_days: string;
  cleared_countries: string[];
  opt_out_he: string;
  opt_out_en: string;
}

const toDraft = (settings: OutreachSettings): RulesDraft => ({
  ...settings,
  stale_days: String(settings.stale_days),
  max_followups: String(settings.max_followups),
  followup_after_days: String(settings.followup_after_days),
});

const wholeIn = (text: string, [min, max]: readonly [number, number]): number | null => {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
};

export type RulesProblem = 'companyName' | 'staleDays' | 'followupAfter' | 'optOut' | 'tooLong';

/** What is wrong with the form, the first problem only; null when it can be saved. */
export function rulesProblem(draft: RulesDraft): RulesProblem | null {
  if (draft.company_name.trim() === '' || draft.company_name.trim().length > SETTING_LIMITS.company_name) return 'companyName';
  if (wholeIn(draft.stale_days, SETTING_LIMITS.stale_days) === null) return 'staleDays';
  if (wholeIn(draft.followup_after_days, SETTING_LIMITS.followup_after_days) === null) return 'followupAfter';
  if (draft.opt_out_he.trim() === '' || draft.opt_out_en.trim() === '') return 'optOut';
  if ([draft.opt_out_he, draft.opt_out_en].some((text) => text.trim().length > SETTING_LIMITS.opt_out)) return 'tooLong';
  return null;
}

/** Only what changed, in the shape save_outreach_settings takes. */
export function rulesChanges(saved: OutreachSettings, draft: RulesDraft): Partial<OutreachSettings> {
  const changes: Partial<OutreachSettings> = {};
  if (draft.company_name.trim() !== saved.company_name) changes.company_name = draft.company_name.trim();
  for (const key of ['stale_days', 'max_followups', 'followup_after_days'] as const) {
    if (Number(draft[key]) !== saved[key]) changes[key] = Number(draft[key]);
  }
  if (draft.cleared_countries.join('\n') !== saved.cleared_countries.join('\n')) changes.cleared_countries = draft.cleared_countries;
  if (draft.opt_out_he.trim() !== saved.opt_out_he) changes.opt_out_he = draft.opt_out_he.trim();
  if (draft.opt_out_en.trim() !== saved.opt_out_en) changes.opt_out_en = draft.opt_out_en.trim();
  return changes;
}

function Countries({ countries, onChange, inputId }: { countries: string[]; onChange: (next: string[]) => void; inputId: string }) {
  const { t } = useI18n();
  const [next, setNext] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  function add() {
    const country = next.trim();
    if (country === '') return;
    if (country.length > SETTING_LIMITS.country) return setProblem(t('settings.outreach.countryTooLong', { max: SETTING_LIMITS.country }));
    if (countries.some((item) => item.toLowerCase() === country.toLowerCase())) return setProblem(t('settings.outreach.countryTwice', { country }));
    if (countries.length >= SETTING_LIMITS.countries) return setProblem(t('settings.outreach.countriesMax', { max: SETTING_LIMITS.countries }));
    setProblem(null);
    onChange([...countries, country]);
    setNext('');
    return undefined;
  }
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label={t('settings.outreach.countries')} className="flex flex-wrap gap-1.5">
        {countries.length === 0 && <li className="text-sm text-danger-fg">{t('settings.outreach.noCountries')}</li>}
        {countries.map((country) => (
          <li key={country}>
            <Badge tone="info">
              <bdi>{country}</bdi>
              <IconButton icon={X} size="sm" label={t('settings.outreach.removeCountry', { country })} className="-me-1 h-5 w-5 md:h-5"
                onClick={() => onChange(countries.filter((item) => item !== country))} />
            </Badge>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <TextInput id={inputId} value={next} maxLength={SETTING_LIMITS.country + 1} className="max-w-64" onChange={(event) => setNext(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
        <Button variant="secondary" icon={Plus} offlineOk onClick={add}>{t('settings.outreach.addCountry')}</Button>
      </div>
      {problem && <p role="alert" className="text-xs text-danger-fg">{problem}</p>}
    </div>
  );
}

function RulesForm({ saved }: { saved: OutreachSettings }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [draft, setDraft] = useState<RulesDraft>(() => toDraft(saved));
  const [shownProblem, setShownProblem] = useState<RulesProblem | null>(null);
  const save = useOutreachAction(saveOutreachSettings, { invalidates: [['settings'], ['drafts'], ['leads']] });
  const changes = rulesChanges(saved, draft);
  const dirty = Object.keys(changes).length > 0;
  const optOutChanged = changes.opt_out_he !== undefined || changes.opt_out_en !== undefined;
  const set = (patch: Partial<RulesDraft>) => setDraft({ ...draft, ...patch });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const problem = rulesProblem(draft);
    setShownProblem(problem);
    if (problem !== null || !dirty) return;
    const next = await save.run(changes);
    if (next) {
      setDraft(toDraft(next));
      toast({ tone: 'success', title: t('settings.outreach.saved') });
    }
  }

  return (
    <form id={formId} noValidate onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
      <ErrorBox message={shownProblem ? t(`settings.outreach.problem.${shownProblem}` satisfies StringKey) : save.error} />
      <Card title={t('settings.outreach.business')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldLabel label={t('settings.outreach.companyName')} htmlFor={`${formId}-company`} required hint={t('settings.outreach.companyNameHint')}>
            <TextInput id={`${formId}-company`} maxLength={SETTING_LIMITS.company_name} value={draft.company_name} aria-describedby={`${formId}-company-hint`}
              onChange={(event) => set({ company_name: event.target.value })} />
          </FieldLabel>
          <FieldLabel label={t('settings.outreach.staleDays')} htmlFor={`${formId}-stale`} hint={t('settings.outreach.staleDaysHint')}>
            <TextInput id={`${formId}-stale`} type="number" min={1} max={365} value={draft.stale_days} aria-describedby={`${formId}-stale-hint`}
              onChange={(event) => set({ stale_days: event.target.value })} />
          </FieldLabel>
          <FieldLabel label={t('settings.outreach.maxFollowups')} htmlFor={`${formId}-max`} hint={t('settings.outreach.maxFollowupsHint')}>
            <Select id={`${formId}-max`} value={draft.max_followups} aria-describedby={`${formId}-max-hint`} onChange={(event) => set({ max_followups: event.target.value })}>
              {['1', '2', '3'].map((value) => <option key={value} value={value}>{value}</option>)}
            </Select>
          </FieldLabel>
          <FieldLabel label={t('settings.outreach.followupAfter')} htmlFor={`${formId}-after`} hint={t('settings.outreach.followupAfterHint')}>
            <TextInput id={`${formId}-after`} type="number" min={1} max={60} value={draft.followup_after_days} aria-describedby={`${formId}-after-hint`}
              onChange={(event) => set({ followup_after_days: event.target.value })} />
          </FieldLabel>
        </div>
      </Card>
      <Card title={t('settings.outreach.rules')}>
        <div className="flex flex-col gap-4">
          <FieldLabel label={t('settings.outreach.countries')} htmlFor={`${formId}-country`} hint={t('settings.outreach.countriesHint')}>
            <Countries inputId={`${formId}-country`} countries={draft.cleared_countries} onChange={(cleared_countries) => set({ cleared_countries })} />
          </FieldLabel>
          {(['he', 'en'] as const).map((language) => (
            <FieldLabel key={language} label={t('settings.outreach.optOut', { language: languageLabel(t, language) })} htmlFor={`${formId}-optout-${language}`} required>
              <Textarea id={`${formId}-optout-${language}`} dir={language === 'he' ? 'rtl' : 'ltr'} rows={2} maxLength={SETTING_LIMITS.opt_out}
                value={language === 'he' ? draft.opt_out_he : draft.opt_out_en}
                onChange={(event) => set(language === 'he' ? { opt_out_he: event.target.value } : { opt_out_en: event.target.value })} />
            </FieldLabel>
          ))}
          <Notice tone={optOutChanged ? 'signal' : 'neutral'} icon={TriangleAlert}>{t('settings.outreach.optOutWarning')}</Notice>
          <Link to="/lists?tab=contact" className="self-start text-sm font-medium text-link hover:underline">{t('settings.outreach.dncLink')}</Link>
        </div>
      </Card>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={!dirty || save.busy} offlineOk onClick={() => { setDraft(toDraft(saved)); setShownProblem(null); }}>{t('settings.outreach.undo')}</Button>
        <Button type="submit" loading={save.busy} disabled={!dirty}>{t('common.save')}</Button>
      </div>
    </form>
  );
}

function TemplateForm({ language, template }: { language: Language; template: MessageTemplate | undefined }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [name, setName] = useState(template?.name ?? t('settings.outreach.templateName.default'));
  const [subject, setSubject] = useState(template?.subject ?? '');
  const [body, setBody] = useState(template?.body ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const save = useOutreachAction(saveMessageTemplate, { invalidates: [['message_templates']] });
  const dir = language === 'he' ? 'rtl' : 'ltr';

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (name.trim() === '') return setProblem(t('settings.outreach.templateNameRequired'));
    if (body.trim() === '') return setProblem(t('settings.outreach.templateBodyRequired'));
    const unknown = unknownPlaceholders(`${subject}\n${body}`);
    if (unknown.length > 0) return setProblem(t('settings.outreach.unknownPlaceholders', { names: unknown.map((item) => `{{${item}}}`).join(', ') }));
    setProblem(null);
    if (await save.run({ language, name: name.trim(), subject: subject.trim(), body })) {
      toast({ tone: 'success', title: t('settings.outreach.templateSaved', { language: languageLabel(t, language) }) });
    }
    return undefined;
  }

  return (
    <form onSubmit={(event) => { void submit(event); }} aria-label={t('settings.outreach.templateFor', { language: languageLabel(t, language) })}
      className="flex flex-col gap-3 rounded-card border border-line p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
        {languageLabel(t, language)}
        {!template && <Badge tone="signal">{t('settings.outreach.templateMissing')}</Badge>}
      </h3>
      <ErrorBox message={problem ?? save.error} />
      <FieldLabel label={t('settings.outreach.templateName')} htmlFor={`${formId}-name`} required>
        <TextInput id={`${formId}-name`} dir={dir} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
      </FieldLabel>
      <FieldLabel label={t('outreach.field.subject')} htmlFor={`${formId}-subject`} hint={t('settings.outreach.templateSubjectHint')}>
        <TextInput id={`${formId}-subject`} dir={dir} maxLength={300} value={subject} aria-describedby={`${formId}-subject-hint`} onChange={(event) => setSubject(event.target.value)} />
      </FieldLabel>
      <FieldLabel label={t('outreach.field.content')} htmlFor={`${formId}-body`} required>
        <Textarea id={`${formId}-body`} dir={dir} rows={8} maxLength={20_000} value={body} onChange={(event) => setBody(event.target.value)} />
      </FieldLabel>
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" loading={save.busy}>{t('settings.outreach.templateSave')}</Button>
      </div>
    </form>
  );
}

export function OutreachSettingsPage() {
  const { t } = useI18n();
  const settings = useQuery(outreachSettingsQuery());
  const templates = useQuery(messageTemplatesQuery());
  return (
    <>
      <PageHeader title={t('settings.outreach.title')} breadcrumb={[{ label: t('nav.settings'), to: '/settings' }]} subtitle={t('settings.outreach.subtitle')} />
      <PageBody>
        <div className="flex flex-col gap-6">
          <Loaded query={settings} skeleton={<SkeletonRows rows={6} />}>{(saved) => <RulesForm key={JSON.stringify(saved)} saved={saved} />}</Loaded>
          <Card title={t('settings.outreach.templates')}>
            <p className="mb-3 text-sm text-muted">{t('settings.outreach.templatesHint')}</p>
            <p className="mb-4 flex flex-wrap gap-1.5 text-xs text-subtle" aria-label={t('settings.outreach.placeholders')}>
              {FOLLOWUP_PLACEHOLDERS.map((name) => <code key={name} dir="ltr" className="rounded-xs bg-sunken px-1 py-0.5">{`{{${name}}}`}</code>)}
            </p>
            <Loaded query={templates} skeleton={<SkeletonRows rows={4} />}>
              {(rows) => (
                <div className="grid gap-4 wide:grid-cols-2">
                  {LANGUAGES.map((language) => {
                    const template = rows.find((row) => row.language === language);
                    return <TemplateForm key={`${language}-${template?.updated_at ?? 'new'}`} language={language} template={template} />;
                  })}
                </div>
              )}
            </Loaded>
          </Card>
        </div>
      </PageBody>
    </>
  );
}
