// Text helpers of Outreach without a screen: the follow-up template's placeholders, the links that open a message in
// the person's own mail, LinkedIn or WhatsApp, and the first line of a message. Pure, so they are tested directly.

/** The placeholders a follow-up template may use (the old follow-up template's, rule R-FUP-14). */
export const FOLLOWUP_PLACEHOLDERS = [
  'contact_name', 'company_name', 'deal_title', 'followup_number', 'max_followups', 'sender_name', 'our_company', 'today',
] as const;
export type FollowupPlaceholder = (typeof FOLLOWUP_PLACEHOLDERS)[number];
export type TemplateValues = Record<FollowupPlaceholder, string>;

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** The placeholders a text uses that are not known (rule R-FUP-14: a placeholder without a value is an error). */
export function unknownPlaceholders(text: string): string[] {
  const known = new Set<string>(FOLLOWUP_PLACEHOLDERS);
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ''))].filter((name) => !known.has(name));
}

export class TemplateError extends Error {
  readonly placeholder: string;

  constructor(placeholder: string) {
    super(`The placeholder {{${placeholder}}} has no value here.`);
    this.name = 'TemplateError';
    this.placeholder = placeholder;
  }
}

/** Fills the placeholders; an unknown one throws a TemplateError instead of leaving a gap. */
export function renderTemplate(text: string, values: TemplateValues): string {
  return text.replace(PLACEHOLDER, (_match, name: string) => {
    const value = (values as Record<string, string | undefined>)[name];
    if (value === undefined) throw new TemplateError(name);
    return value;
  });
}

/** A mail link that opens the person's mail with the address, subject and text filled in. */
export function mailtoHref(email: string, subject: string | null, body: string): string {
  const query = [subject ? `subject=${encodeURIComponent(subject)}` : null, `body=${encodeURIComponent(body)}`].filter(Boolean).join('&');
  return `mailto:${email.trim()}?${query}`;
}

/** A WhatsApp link to an international number with the text filled in. */
export function whatsappHref(phone: string, text: string): string {
  const digits = phone.replace(/[^0-9]/g, '').replace(/^00/, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** A LinkedIn address only when it is a web address. */
export function linkedinHref(url: string): string | null {
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

/** The first line of a message that is not empty and not the mark: the queue's one-line summary. */
export function firstLine(content: string): string {
  return content.split('\n').map((line) => line.trim()).find((line) => line !== '' && line !== 'פרסומת') ?? '';
}

/** The local date and time of a datetime-local field as an ISO time; null when it is empty or not a time. */
export function localInputToIso(value: string): string | null {
  if (value.trim() === '') return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

/** Now as a datetime-local value (minutes), in the browser's time zone. */
export function nowLocalInput(now: Date = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
