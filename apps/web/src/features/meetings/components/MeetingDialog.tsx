// Scheduling a meeting, or changing (rescheduling) one: purpose, date and time, length, place or link, and who takes
// part – the company's confirmed people and YMT people. Opened from a lead (the lead and its company are fixed), from
// a company (the company is fixed, a lead of it can be chosen) or from the Meetings screen (the company is searched).

import { useId, useState, type SubmitEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MEETING_KINDS, type MeetingKind } from '@ymt/domain';
import { useProfile } from '@/features/auth/index.ts';
import { CompanyPicker } from '@/features/companyPicker/components/CompanyPicker.tsx';
import type { CompanyChoice } from '@/features/companyPicker/index.ts';
import { companyContactsQuery } from '@/features/contacts/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Checkbox, Dialog, ErrorBox, FieldLabel, Notice, Select, SkeletonRows, TextInput, Textarea, useToast } from '@/shared/ui/index.ts';
import {
  DEFAULT_DURATION, DURATION_MAX, DURATION_MIN, LOCATION_MAX, TITLE_MAX, changeMeeting, meetingProblems, openLeadsQuery, scheduleMeeting,
  type Meeting, type MeetingInput, type MeetingItem, type MeetingProblem,
} from '../api.ts';

export const DURATIONS = [15, 30, 45, 60, 90, 120, 180] as const;
const INVALIDATES = [['meetings'], ['leads'], ['activities'], ['contacts']] as const;

/** Where a new meeting is scheduled from. */
export type ScheduleFrom =
  | { kind: 'lead'; lead: { id: number; company_id: number; company_name: string; business_need: string } }
  | { kind: 'company'; company: CompanyChoice }
  /** From the Meetings screen; `start` is the empty time chosen in the week. */
  | { kind: 'anywhere'; start?: { date: string; time: string } };

/** What is already known about a new meeting, for example from the call that agreed on it. */
export interface MeetingPreset {
  title: string;
  /** ISO date-time. */
  scheduled_at: string;
  kind: MeetingKind;
}

const PROBLEM_KEYS: Record<MeetingProblem, StringKey> = {
  title: 'meetings.form.titleNeeded', titleLong: 'meetings.form.titleLong', time: 'meetings.form.timeNeeded', duration: 'meetings.form.durationInvalid',
  locationLong: 'meetings.form.locationLong',
};

const pad = (number: number) => String(number).padStart(2, '0');
/** The local date and time of a date-time, as the date and time inputs take them. */
function localParts(iso: string): { date: string; time: string } {
  const at = new Date(iso);
  return { date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`, time: `${pad(at.getHours())}:${pad(at.getMinutes())}` };
}
/** A local date and time as an ISO date-time; empty when either is missing. */
export function toIso(date: string, time: string): string {
  if (date === '' || time === '') return '';
  const at = new Date(`${date}T${time}`);
  return Number.isNaN(at.getTime()) ? '' : at.toISOString();
}

/** Tomorrow at 10:00, local time: where a new meeting starts. */
function defaultStart(now: Date = new Date()): { date: string; time: string } {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0);
  return localParts(tomorrow.toISOString());
}

function toggle<Value>(list: readonly Value[], value: Value, on: boolean): Value[] {
  return on ? (list.includes(value) ? [...list] : [...list, value]) : list.filter((item) => item !== value);
}

interface AttendeesProps {
  formId: string;
  companyId: number | null;
  contactIds: readonly number[];
  personIds: readonly string[];
  onContacts: (ids: number[]) => void;
  onPeople: (ids: string[]) => void;
}

function Attendees({ formId, companyId, contactIds, personIds, onContacts, onPeople }: AttendeesProps) {
  const { t } = useI18n();
  const contacts = useQuery({ ...companyContactsQuery(companyId ?? 0), enabled: companyId !== null });
  const people = useQuery(peopleQuery());
  const box = 'relative flex max-h-44 flex-col gap-1 overflow-auto rounded-control border border-line p-2';
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <fieldset className="min-w-0">
        <legend className="mb-1 text-xs font-medium text-muted">{t('meetings.form.theirPeople')}</legend>
        {companyId === null ? <p className="text-xs text-subtle">{t('meetings.form.pickCompanyFirst')}</p>
          : contacts.data === undefined ? <SkeletonRows rows={2} />
            : contacts.data.length === 0 ? <p className="text-xs text-subtle">{t('meetings.form.noPeople')}</p>
              : (
                <div className={box}>
                  {contacts.data.map((contact) => (
                    <label key={contact.id} htmlFor={`${formId}-c${contact.id}`} className="flex items-start gap-2 text-sm">
                      <Checkbox id={`${formId}-c${contact.id}`} className="mt-0.5" checked={contactIds.includes(contact.id)}
                        onChange={(event) => onContacts(toggle(contactIds, contact.id, event.target.checked))} />
                      <span className="min-w-0">
                        <bdi className="block">{contact.full_name}</bdi>
                        {contact.job_title && <bdi className="block text-xs text-subtle">{contact.job_title}</bdi>}
                      </span>
                    </label>
                  ))}
                </div>
              )}
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="mb-1 text-xs font-medium text-muted">{t('meetings.form.ourPeople')}</legend>
        {people.data === undefined ? <SkeletonRows rows={2} /> : (
          <div className={box}>
            {people.data.map((person) => (
              <label key={person.id} htmlFor={`${formId}-p${person.id}`} className="flex items-center gap-2 text-sm">
                <Checkbox id={`${formId}-p${person.id}`} checked={personIds.includes(person.id)}
                  onChange={(event) => onPeople(toggle(personIds, person.id, event.target.checked))} />
                <bdi>{person.display_name}</bdi>
              </label>
            ))}
          </div>
        )}
      </fieldset>
    </div>
  );
}

interface MeetingFormProps {
  /** A new meeting from here, or the meeting to change. */
  mode: { kind: 'new'; from: ScheduleFrom; preset?: MeetingPreset } | { kind: 'change'; meeting: MeetingItem };
  onClose: () => void;
  /** After onClose. Of two address changes in one step only the last counts, so this one also takes `new` out. */
  onSaved?: (meeting: Meeting) => void;
}

function MeetingForm({ mode, onClose, onSaved }: MeetingFormProps) {
  const { t } = useI18n();
  const toast = useToast();
  const profile = useProfile();
  const formId = useId();
  const existing = mode.kind === 'change' ? mode.meeting : null;
  const from = mode.kind === 'new' ? mode.from : null;
  const preset = mode.kind === 'new' ? mode.preset : undefined;
  const given = existing ?? preset;
  const start = given ? localParts(given.scheduled_at) : (from?.kind === 'anywhere' && from.start) || defaultStart();

  const fixedCompany: CompanyChoice | null = existing
    ? (existing.company ?? null)
    : from?.kind === 'lead' ? { id: from.lead.company_id, name: from.lead.company_name } : from?.kind === 'company' ? from.company : null;
  const [company, setCompany] = useState<CompanyChoice | null>(fixedCompany);
  const [leadId, setLeadId] = useState<string>(from?.kind === 'lead' ? String(from.lead.id) : '');
  const [title, setTitle] = useState(given?.title ?? '');
  const [kind, setKind] = useState<MeetingKind | null>(existing ? MEETING_KINDS.find((item) => item === existing.kind) ?? null : preset?.kind ?? 'video');
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [duration, setDuration] = useState(String(existing?.duration_minutes ?? DEFAULT_DURATION));
  const [location, setLocation] = useState(existing?.location ?? '');
  const [contactIds, setContactIds] = useState<number[]>(existing ? existing.attendee_contact_ids.map(Number) : []);
  const [personIds, setPersonIds] = useState<string[]>(existing ? existing.attendee_person_ids : [profile.id]);
  const [checked, setChecked] = useState(false);

  const companyFixed = existing !== null || from?.kind === 'lead' || from?.kind === 'company';
  const leadChoosable = existing === null && from?.kind !== 'lead' && company !== null;
  const leads = useQuery({ ...openLeadsQuery(company?.id ?? 0), enabled: leadChoosable });

  const save = useAction(async (input: MeetingInput): Promise<Meeting> => (existing
    ? changeMeeting(existing.id, input)
    : scheduleMeeting({ ...input, lead_id: leadId === '' ? null : Number(leadId), company_id: company?.id ?? null })), { invalidates: INVALIDATES });

  const input: MeetingInput = {
    title, kind, scheduled_at: toIso(date, time), duration_minutes: Number(duration), location, contact_ids: contactIds, person_ids: personIds,
  };
  const problems = meetingProblems(input);
  const needsWho = company === null && contactIds.length === 0;
  const show = (problem: MeetingProblem) => (checked && problems.includes(problem) ? t(PROBLEM_KEYS[problem], { max: problem === 'titleLong' ? TITLE_MAX : LOCATION_MAX }) : undefined);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setChecked(true);
    if (problems.length > 0 || needsWho) return;
    const saved = await save.run(input);
    if (saved === undefined) return;
    toast({ tone: 'success', title: existing ? t('meetings.form.changed') : t('meetings.form.scheduled', { title: saved.title }) });
    onClose();
    onSaved?.(saved);
  }

  const description = from?.kind === 'lead' ? from.lead.business_need : undefined;
  return (
    <Dialog
      open
      onClose={onClose}
      width="max-w-[640px]"
      title={existing ? t('meetings.form.changeTitle') : t('meetings.form.newTitle')}
      description={description}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} loading={save.busy}>{existing ? t('meetings.form.save') : t('meetings.form.schedule')}</Button>
        </>
      )}
    >
      <form id={formId} noValidate onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={save.error} />
        <FieldLabel label={t('meetings.form.company')} htmlFor={`${formId}-company`} error={checked && needsWho ? t('meetings.form.whoNeeded') : undefined}>
          {companyFixed
            ? <p id={`${formId}-company`} className="text-sm font-semibold"><bdi>{company?.name ?? t('meetings.noCompany')}</bdi></p>
            : <CompanyPicker id={`${formId}-company`} value={company} onChange={(next) => { setCompany(next); setLeadId(''); setContactIds([]); }} />}
        </FieldLabel>
        {leadChoosable && (leads.data?.length ?? 0) > 0 && (
          <FieldLabel label={t('meetings.form.lead')} htmlFor={`${formId}-lead`} hint={t('meetings.form.leadHint')}>
            <Select id={`${formId}-lead`} value={leadId} aria-describedby={`${formId}-lead-hint`} onChange={(event) => setLeadId(event.target.value)}>
              <option value="">{t('meetings.form.noLead')}</option>
              {(leads.data ?? []).map((lead) => <option key={lead.id} value={lead.id}>{lead.business_need}</option>)}
            </Select>
          </FieldLabel>
        )}
        <FieldLabel label={t('meetings.form.purpose')} htmlFor={`${formId}-title`} required error={show('title') ?? show('titleLong')}>
          <Textarea id={`${formId}-title`} rows={2} data-autofocus={companyFixed ? true : undefined} maxLength={TITLE_MAX} value={title}
            invalid={show('title') !== undefined} placeholder={t('meetings.form.purposePlaceholder')} onChange={(event) => setTitle(event.target.value)} />
        </FieldLabel>
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-muted">{t('meetings.form.kind')}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {MEETING_KINDS.map((item) => (
              <label key={item} htmlFor={`${formId}-kind-${item}`} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                <input id={`${formId}-kind-${item}`} type="radio" name={`${formId}-kind`} value={item} checked={kind === item} onChange={() => setKind(item)}
                  className="accent-[var(--primary)]" />
                {t(`meetings.kind.${item}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <FieldLabel label={t('meetings.form.date')} htmlFor={`${formId}-date`} required error={show('time')}>
            <TextInput id={`${formId}-date`} type="date" value={date} invalid={show('time') !== undefined} onChange={(event) => setDate(event.target.value)} />
          </FieldLabel>
          <FieldLabel label={t('meetings.form.time')} htmlFor={`${formId}-time`} required>
            <TextInput id={`${formId}-time`} type="time" step={300} value={time} onChange={(event) => setTime(event.target.value)} />
          </FieldLabel>
          <FieldLabel label={t('meetings.form.duration')} htmlFor={`${formId}-duration`} error={show('duration')}>
            <Select id={`${formId}-duration`} value={duration} onChange={(event) => setDuration(event.target.value)}>
              {[...new Set([...DURATIONS, Number(duration)])].filter((minutes) => minutes >= DURATION_MIN && minutes <= DURATION_MAX).sort((a, b) => a - b)
                .map((minutes) => <option key={minutes} value={minutes}>{t('meetings.minutes', { count: minutes })}</option>)}
            </Select>
          </FieldLabel>
        </div>
        <FieldLabel label={t('meetings.form.location')} htmlFor={`${formId}-location`} error={show('locationLong')}>
          <TextInput id={`${formId}-location`} dir="auto" maxLength={LOCATION_MAX} value={location} placeholder={t('meetings.form.locationPlaceholder')}
            onChange={(event) => setLocation(event.target.value)} />
        </FieldLabel>
        <Attendees formId={formId} companyId={company?.id ?? null} contactIds={contactIds} personIds={personIds} onContacts={setContactIds} onPeople={setPersonIds} />
        {existing !== null && existing.attendee_contact_ids.length === 0 && existing.attendee_person_ids.length === 0 && existing.attendees && (
          <Notice className="mb-0">{t('meetings.form.oldAttendees', { names: existing.attendees })}</Notice>
        )}
      </form>
    </Dialog>
  );
}

interface ScheduleMeetingDialogProps {
  /** Where the meeting is scheduled from; null keeps the dialog shut. */
  from: ScheduleFrom | null;
  preset?: MeetingPreset;
  onClose: () => void;
  onSaved?: (meeting: Meeting) => void;
}

export function ScheduleMeetingDialog({ from, preset, onClose, onSaved }: ScheduleMeetingDialogProps) {
  // Mounted while open, so every opening starts from an empty form.
  return from === null ? null : <MeetingForm mode={{ kind: 'new', from, preset }} onClose={onClose} onSaved={onSaved} />;
}

export function ChangeMeetingDialog({ meeting, onClose }: { meeting: MeetingItem | null; onClose: () => void }) {
  return meeting === null ? null : <MeetingForm key={meeting.id} mode={{ kind: 'change', meeting }} onClose={onClose} />;
}
