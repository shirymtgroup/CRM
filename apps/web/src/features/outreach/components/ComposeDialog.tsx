// Writing a draft into the approval queue. Nothing is sent: the draft waits under Outreach → To approve.
//
// First approach (from the lead page and the lead-flow quick view, for an open lead): pick the person and the channel
// from first_approach_options, where a blocked choice stays listed with its reason (rule R-LEG-13); then the language,
// the subject (e-mail) and the text. Follow-up (from Outreach → Follow-ups due): the channel is the first approach's,
// and the text starts from the follow-up template of the language, its placeholders filled (rule R-FUP-14).
// In both, the database adds the opt-out sentence and, for a recipient in Israel, the mark "פרסומת".

import { useId, useMemo, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Info } from 'lucide-react';
import { LANGUAGES, type DraftChannel, type Language } from '@ymt/domain';
import { useProfile } from '@/features/auth/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { Badge, Button, Dialog, EmptyState, ErrorBox, FieldLabel, Notice, Select, SkeletonRows, TextInput, Textarea, useToast } from '@/shared/ui/index.ts';
import {
  createDraft, firstApproachOptionsQuery, followupContextQuery, messageTemplatesQuery, outreachSettingsQuery, type ApproachOption, type FollowupDue,
  type MessageTemplate, type NewDraft, type OutreachSettings,
} from '../api.ts';
import { blockerText, isIsrael } from '../blockers.ts';
import { useOutreachAction } from '../hooks/useOutreachAction.ts';
import { channelIcon, channelLabel, languageLabel } from '../labels.ts';
import { ChannelIcon } from './ChannelIcon.tsx';
import { renderTemplate, TemplateError, type TemplateValues } from '../text.ts';
import { CONTENT_MAX, SUBJECT_MAX } from './DraftDialogs.tsx';

const toLanguage = (value: string | null | undefined): Language => LANGUAGES.find((language) => language === value) ?? 'en';

export interface ComposeLead {
  id: number;
  company_name: string;
}

interface Person {
  contact_id: number;
  full_name: string;
  job_title: string | null;
  recipient_country: string | null;
  channels: ApproachOption[];
}

/** The options by person, in the database's order (role-checked people first). */
export function peopleOf(options: readonly ApproachOption[]): Person[] {
  const people = new Map<number, Person>();
  for (const option of options) {
    const person = people.get(option.contact_id) ?? { contact_id: option.contact_id, full_name: option.full_name ?? '', job_title: option.job_title,
      recipient_country: option.recipient_country, channels: [] };
    person.channels.push(option);
    people.set(option.contact_id, person);
  }
  return [...people.values()];
}

/** The line under the text: what the database adds to it. */
function AddedNotice({ settings, language, country, channel }: { settings: OutreachSettings | undefined; language: Language; country: string | null; channel: string }) {
  const { t } = useI18n();
  const sentence = settings ? (language === 'he' ? settings.opt_out_he : settings.opt_out_en) : null;
  return (
    <Notice icon={Info}>
      {t('outreach.compose.added')}
      {sentence && <span dir={language === 'he' ? 'rtl' : 'ltr'} className="mt-1 block rounded-xs bg-success-soft px-1 text-fg">{sentence}</span>}
      {isIsrael(country) && channel !== 'linkedin' && <span className="mt-1 block">{t('outreach.compose.markAdded')}</span>}
    </Notice>
  );
}

interface TextFieldsProps {
  formId: string;
  language: Language;
  onLanguage: (language: Language) => void;
  email: boolean;
  subject: string;
  onSubject: (value: string) => void;
  subjectRequired: boolean;
  content: string;
  onContent: (value: string) => void;
}

function TextFields({ formId, language, onLanguage, email, subject, onSubject, subjectRequired, content, onContent }: TextFieldsProps) {
  const { t } = useI18n();
  const dir = language === 'he' ? 'rtl' : 'ltr';
  return (
    <>
      <FieldLabel label={t('outreach.field.language')} htmlFor={`${formId}-language`}>
        <Select id={`${formId}-language`} value={language} onChange={(event) => onLanguage(toLanguage(event.target.value))} className="max-w-48">
          {LANGUAGES.map((item) => <option key={item} value={item}>{languageLabel(t, item)}</option>)}
        </Select>
      </FieldLabel>
      {email && (
        <FieldLabel label={t('outreach.field.subject')} htmlFor={`${formId}-subject`} required={subjectRequired}
          hint={subjectRequired ? undefined : t('outreach.compose.subjectReHint')}>
          <TextInput id={`${formId}-subject`} dir={dir} maxLength={SUBJECT_MAX} value={subject} aria-describedby={subjectRequired ? undefined : `${formId}-subject-hint`}
            onChange={(event) => onSubject(event.target.value)} />
        </FieldLabel>
      )}
      <FieldLabel label={t('outreach.field.content')} htmlFor={`${formId}-content`} required>
        <Textarea id={`${formId}-content`} dir={dir} rows={10} maxLength={CONTENT_MAX} value={content} onChange={(event) => onContent(event.target.value)} />
      </FieldLabel>
    </>
  );
}

function useSaved(onClose: () => void) {
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  return (draftId: number) => {
    toast({ tone: 'success', title: t('outreach.compose.saved'), action: { label: t('outreach.compose.openQueue'), onClick: () => { void navigate(`/outreach?view=approve&draft=${draftId}`); } } });
    onClose();
  };
}

// ---------------------------------------------------------------- first approach

function FirstApproachForm({ lead, onClose }: { lead: ComposeLead; onClose: () => void }) {
  const { t } = useI18n();
  const formId = useId();
  const options = useQuery(firstApproachOptionsQuery(lead.id));
  const settings = useQuery(outreachSettingsQuery());
  const people = useMemo(() => peopleOf(options.data ?? []), [options.data]);
  const [choice, setChoice] = useState<{ contactId: number; channel: DraftChannel } | null>(null);
  const [language, setLanguage] = useState<Language>('en');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const save = useOutreachAction(createDraft);
  const saved = useSaved(onClose);
  const person = people.find((item) => item.contact_id === choice?.contactId);
  const email = choice?.channel === 'email';

  function pick(target: Person, option: ApproachOption) {
    const channel = (['email', 'linkedin', 'whatsapp'] as const).find((item) => item === option.channel);
    if (!channel || option.blockers.length > 0) return;
    if (choice?.contactId !== target.contact_id) setLanguage(isIsrael(target.recipient_country) ? 'he' : 'en');
    setChoice({ contactId: target.contact_id, channel });
    setProblem(null);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (choice === null) return setProblem(t('outreach.compose.pickPerson'));
    if (email && subject.trim() === '') return setProblem(t('outreach.edit.subjectRequired'));
    if (content.trim() === '') return setProblem(t('outreach.edit.contentRequired'));
    setProblem(null);
    const input: NewDraft = { kind: 'first_approach', lead_id: lead.id, contact_id: choice.contactId, channel: choice.channel, language, content,
      ...(email ? { subject } : {}) };
    const draft = await save.run(input);
    if (draft) saved(draft.id);
    return undefined;
  }

  const ready = options.data !== undefined;
  const open = people.some((item) => item.channels.some((option) => option.blockers.length === 0));

  return (
    <Dialog open onClose={onClose} width="720px" title={t('outreach.compose.firstTitle', { company: lead.company_name })} description={t('outreach.compose.firstHint')}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} loading={save.busy} disabled={!ready || !open}>{t('outreach.compose.save')}</Button>
        </>
      )}>
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={options.error?.message ?? problem ?? save.error} onRetry={options.error ? () => { void options.refetch(); } : undefined} />
        {!ready && !options.error && <SkeletonRows rows={3} />}
        {ready && people.length === 0 && (
          <EmptyState title={t('outreach.compose.noPeople')}>{t('outreach.compose.noPeopleHint')}</EmptyState>
        )}
        {ready && people.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium text-fg">{t('outreach.compose.whom')}</legend>
            <ul className="divide-y divide-line rounded-card border border-line">
              {people.map((item) => (
                <li key={item.contact_id} className="flex flex-col gap-2 px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <b className="font-semibold text-fg"><bdi>{item.full_name}</bdi></b>
                    {item.job_title && <span className="text-subtle"><bdi>{item.job_title}</bdi></span>}
                    {item.recipient_country && <Badge><bdi>{item.recipient_country}</bdi></Badge>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {item.channels.map((option) => {
                      const selected = choice?.contactId === item.contact_id && choice.channel === option.channel;
                      const reason = option.blockers.length > 0 ? option.blockers.map((code) => blockerText(t, code)).join(' ') : undefined;
                      return (
                        <Button key={option.channel} size="sm" variant={selected ? 'primary' : 'secondary'} icon={selected ? Check : channelIcon(option.channel)}
                          aria-pressed={selected} disabled={reason !== undefined} disabledReason={reason}
                          aria-label={t('outreach.compose.channelFor', { channel: channelLabel(t, option.channel), name: item.full_name })}
                          onClick={() => pick(item, option)}>
                          {channelLabel(t, option.channel)}
                        </Button>
                      );
                    })}
                  </div>
                  {item.channels.some((option) => option.blockers.length > 0) && (
                    <ul className="flex flex-col gap-0.5 text-xs text-subtle">
                      {item.channels.filter((option) => option.blockers.length > 0).map((option) => (
                        <li key={option.channel}>
                          <span className="font-medium text-muted">{channelLabel(t, option.channel)}:</span> {option.blockers.map((code) => blockerText(t, code)).join(' ')}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {ready && people.length > 0 && !open && <Notice tone="signal">{t('outreach.compose.nobodyOpen')}</Notice>}
        {choice !== null && person && (
          <>
            <TextFields formId={formId} language={language} onLanguage={setLanguage} email={email} subject={subject} onSubject={setSubject} subjectRequired
              content={content} onContent={setContent} />
            <AddedNotice settings={settings.data} language={language} country={person.recipient_country} channel={choice.channel} />
          </>
        )}
      </form>
    </Dialog>
  );
}

export function FirstApproachDialog({ lead, onClose }: { lead: ComposeLead | null; onClose: () => void }) {
  return lead === null ? null : <FirstApproachForm key={lead.id} lead={lead} onClose={onClose} />;
}

// ---------------------------------------------------------------- follow-up

/** The template of a language with its placeholders filled; an unknown placeholder is reported, not left in. */
export function followupStart(template: MessageTemplate | undefined, values: TemplateValues): { subject: string; content: string; missing: string | null } {
  if (!template) return { subject: '', content: '', missing: null };
  try {
    return { subject: template.subject ? renderTemplate(template.subject, values) : '', content: renderTemplate(template.body, values), missing: null };
  } catch (error) {
    if (error instanceof TemplateError) return { subject: '', content: '', missing: error.placeholder };
    throw error;
  }
}

interface FollowupFormProps {
  followup: FollowupDue;
  initialLanguage: Language;
  templates: readonly MessageTemplate[];
  settings: OutreachSettings | undefined;
  contactName: string;
  dealTitle: string;
  onClose: () => void;
}

function FollowupForm({ followup, initialLanguage, templates, settings, contactName, dealTitle, onClose }: FollowupFormProps) {
  const { t } = useI18n();
  const formId = useId();
  const profile = useProfile();
  const values: TemplateValues = {
    contact_name: contactName, company_name: followup.company_name ?? '', deal_title: dealTitle, followup_number: String(followup.number),
    max_followups: String(followup.max), sender_name: profile.display_name, our_company: settings?.company_name ?? '', today: new Date().toISOString().slice(0, 10),
  };
  const startOf = (language: Language) => followupStart(templates.find((item) => item.language === language), values);
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [start, setStart] = useState(() => startOf(initialLanguage));
  const [subject, setSubject] = useState(start.subject);
  const [content, setContent] = useState(start.content);
  const [problem, setProblem] = useState<string | null>(null);
  const save = useOutreachAction(createDraft);
  const saved = useSaved(onClose);
  const email = followup.channel === 'email';
  const template = templates.find((item) => item.language === language);

  function changeLanguage(next: Language) {
    const fresh = startOf(next);
    setLanguage(next);
    setStart(fresh);
    setSubject(fresh.subject);
    setContent(fresh.content);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (content.trim() === '') return setProblem(t('outreach.edit.contentRequired'));
    setProblem(null);
    const draft = await save.run({ kind: 'approach_followup', contact_id: followup.contact_id, ...(followup.lead_id === null ? {} : { lead_id: followup.lead_id }),
      language, content, ...(email ? { subject } : {}) });
    if (draft) saved(draft.id);
    return undefined;
  }

  return (
    <Dialog open onClose={onClose} width="680px" title={t('outreach.compose.followupTitle', { name: contactName, number: followup.number, max: followup.max })}
      description={t('outreach.compose.followupHint')}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} loading={save.busy}>{t('outreach.compose.save')}</Button>
        </>
      )}>
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={problem ?? save.error} />
        <p className="flex items-center gap-2 text-sm text-muted">
          <ChannelIcon channel={followup.channel} />{t('outreach.compose.sameChannel', { channel: channelLabel(t, followup.channel) })}
        </p>
        {!template && (
          <Notice tone="signal">
            {t('outreach.compose.noTemplate', { language: languageLabel(t, language) })}{' '}
            <Link to="/settings/outreach" className="font-medium text-link hover:underline">{t('outreach.compose.templatesLink')}</Link>
          </Notice>
        )}
        {start.missing && <Notice tone="signal">{t('outreach.compose.unknownPlaceholder', { name: `{{${start.missing}}}` })}</Notice>}
        <TextFields formId={formId} language={language} onLanguage={changeLanguage} email={email} subject={subject} onSubject={setSubject} subjectRequired={false}
          content={content} onContent={setContent} />
        <AddedNotice settings={settings} language={language} country={null} channel={followup.channel} />
      </form>
    </Dialog>
  );
}

function FollowupLoader({ followup, onClose }: { followup: FollowupDue; onClose: () => void }) {
  const { t } = useI18n();
  const context = useQuery(followupContextQuery(followup.contact_id, followup.lead_id));
  const templates = useQuery(messageTemplatesQuery());
  const settings = useQuery(outreachSettingsQuery());
  const failed = context.error ?? templates.error;
  if (context.data === undefined || templates.data === undefined || (settings.data === undefined && !settings.error)) {
    return (
      <Dialog open onClose={onClose} title={t('outreach.compose.followupTitle', { name: followup.contact_name ?? '', number: followup.number, max: followup.max })}>
        {failed ? <ErrorBox message={failed.message} onRetry={() => { void context.refetch(); void templates.refetch(); }} /> : <SkeletonRows rows={4} />}
      </Dialog>
    );
  }
  return (
    <FollowupForm followup={followup} initialLanguage={toLanguage(context.data.contact?.preferred_language)} templates={templates.data} settings={settings.data}
      contactName={context.data.contact?.full_name ?? followup.contact_name ?? ''} dealTitle={context.data.lead?.business_need ?? ''} onClose={onClose} />
  );
}

export function FollowupDialog({ followup, onClose }: { followup: FollowupDue | null; onClose: () => void }) {
  return followup === null ? null : <FollowupLoader key={followup.contact_id} followup={followup} onClose={onClose} />;
}
