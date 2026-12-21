// The ways to reach a person as small icon links: e-mail, phone and LinkedIn, each only when it is known. A person who
// asked not to be contacted has none, wherever they are listed (rule R-LEG-01); the list shows <OptOutMark> instead.

import { Mail, Phone, UserRound } from 'lucide-react';
import { webAddress } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { buttonClasses } from '@/shared/ui/index.ts';
import type { Contact } from '../api.ts';

const ICON_LINK = buttonClasses({ variant: 'ghost', size: 'sm' });

export function ContactLinks({ contact }: { contact: Pick<Contact, 'full_name' | 'email' | 'phone' | 'linkedin_url' | 'opted_out_at'> }) {
  const { t } = useI18n();
  if (contact.opted_out_at !== null) return null;
  const name = contact.full_name;
  const linkedin = webAddress(contact.linkedin_url);
  return (
    <>
      {contact.email && <a href={`mailto:${contact.email}`} aria-label={t('contacts.mailTo', { name })} title={contact.email} className={ICON_LINK}><Mail aria-hidden="true" size={14} /></a>}
      {contact.phone && <a href={`tel:${contact.phone}`} aria-label={t('contacts.call', { name })} title={contact.phone} className={ICON_LINK}><Phone aria-hidden="true" size={14} /></a>}
      {linkedin && <a href={linkedin} target="_blank" rel="noreferrer" aria-label={t('contacts.linkedinOf', { name })} className={ICON_LINK}><UserRound aria-hidden="true" size={14} /></a>}
    </>
  );
}
