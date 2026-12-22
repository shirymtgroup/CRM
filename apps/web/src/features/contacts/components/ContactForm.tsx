// The form for adding or editing a person at a company. It checks what the database checks (lengths, a role check
// needs a source) so that the person sees a plain sentence first.

import { useQueryClient } from '@tanstack/react-query';
import { DEPARTMENTS, LANGUAGES, PREFERRED_CHANNELS, webAddress } from '@ymt/domain';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { EntityForm, type Field, type StoredValues } from '@/shared/ui/index.ts';
import { createContact, updateContact, type Contact, type ContactInput } from '../api.ts';

export const CONTACT_LIMITS = { full_name: 120, job_title: 120, phone: 40, country: 80, verified_source: 300 } as const;

type Name = 'full_name' | 'job_title' | 'department' | 'preferred_language' | 'preferred_channel' | 'email' | 'phone' | 'country'
  | 'linkedin_url' | 'whatsapp_consent' | 'verified' | 'verified_source';

const LANGUAGE_LABELS = { he: 'contacts.language.he', en: 'contacts.language.en' } as const satisfies Record<(typeof LANGUAGES)[number], StringKey>;

interface ContactFormProps {
  companyId: number;
  /** Given when editing. */
  contact?: Contact;
  onDone: () => void;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

export function ContactForm({ companyId, contact, onDone }: ContactFormProps) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const fields: Field<Name>[] = [
    { name: 'full_name', label: t('contacts.field.fullName'), type: 'text', required: true },
    { name: 'job_title', label: t('contacts.field.jobTitle'), type: 'text' },
    { name: 'department', label: t('contacts.field.department'), type: 'select', required: true,
      options: DEPARTMENTS.map((value) => ({ value, label: t(`department.${value}` satisfies StringKey) })) },
    { name: 'preferred_language', label: t('contacts.field.language'), type: 'select', required: true,
      options: LANGUAGES.map((value) => ({ value, label: t(LANGUAGE_LABELS[value]) })) },
    { name: 'preferred_channel', label: t('contacts.field.channel'), type: 'select',
      options: PREFERRED_CHANNELS.map((value) => ({ value, label: t(`channel.${value}` satisfies StringKey) })) },
    { name: 'email', label: t('contacts.field.email'), type: 'email' },
    { name: 'phone', label: t('contacts.field.phone'), type: 'text' },
    { name: 'country', label: t('contacts.field.country'), type: 'text' },
    { name: 'linkedin_url', label: t('contacts.field.linkedin'), type: 'url', advanced: true, wide: true },
    { name: 'whatsapp_consent', label: t('contacts.field.whatsappConsent'), type: 'checkbox', wide: true },
    { name: 'verified', label: t('contacts.field.verified'), type: 'checkbox', wide: true },
    { name: 'verified_source', label: t('contacts.field.verifiedSource'), type: 'text', wide: true, help: t('contacts.field.verifiedSourceHelp') },
  ];

  async function save(values: StoredValues<Name>) {
    const linkedin = webAddress(text(values.linkedin_url));
    if (linkedin === null && text(values.linkedin_url) !== null) throw new Error(t('contacts.linkedinInvalid'));
    const input: ContactInput = {
      company_id: companyId,
      full_name: text(values.full_name) ?? '',
      job_title: text(values.job_title),
      department: text(values.department) ?? 'other',
      preferred_language: text(values.preferred_language) ?? 'he',
      preferred_channel: text(values.preferred_channel),
      email: text(values.email),
      phone: text(values.phone),
      country: text(values.country),
      linkedin_url: linkedin,
      whatsapp_consent: values.whatsapp_consent === true,
      verified: values.verified === true,
      verified_source: values.verified === true ? text(values.verified_source) : null,
    };
    if (input.full_name === '') throw new Error(t('form.required'));
    const limited: [keyof typeof CONTACT_LIMITS, StringKey][] = [
      ['full_name', 'contacts.field.fullName'], ['job_title', 'contacts.field.jobTitle'], ['phone', 'contacts.field.phone'],
      ['country', 'contacts.field.country'], ['verified_source', 'contacts.field.verifiedSource'],
    ];
    for (const [name, label] of limited) {
      if ((input[name]?.length ?? 0) > CONTACT_LIMITS[name]) throw new Error(t('contacts.tooLong', { field: t(label), max: CONTACT_LIMITS[name] }));
    }
    if (input.email !== null && !/^\S+@\S+\.\S+$/.test(input.email ?? '')) throw new Error(t('contacts.emailInvalid'));
    if (input.verified && input.verified_source === null) throw new Error(t('contacts.sourceRequired'));
    if (contact) await updateContact(contact.id, input);
    else await createContact(input);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['contacts'] }), queryClient.invalidateQueries({ queryKey: ['companies'] })]);
    onDone();
  }

  return (
    <EntityForm
      fields={fields}
      initial={contact ?? { department: 'sales', preferred_language: 'he' }}
      submitLabel={contact ? t('common.save') : t('contacts.add')}
      successMessage={contact ? t('contacts.saved') : t('contacts.added')}
      onCancel={onDone}
      onSubmit={save}
    />
  );
}
