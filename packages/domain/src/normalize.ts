// Canonical forms used for duplicate checks. The same functions run in the browser, the MCP server and Supabase functions.

// Second-level suffixes under which a company registers its name (example.co.il, example.com.au).
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'muni', 'edu', 'ltd', 'plc', 'or', 'ne', 'go']);

/** The registrable domain of a website: "https://shop.Example.co.il/about?x" -> "example.co.il". Null when empty or unparseable. */
export function normalizeDomain(website: string | null | undefined): string | null {
  if (typeof website !== 'string' || website.trim() === '') return null;
  const trimmed = website.trim();
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!URL.canParse(withScheme)) return null;
  const labels = new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '').split('.');
  if (labels.length < 2) return null;
  const last = labels.at(-1) ?? '';
  const beforeLast = labels.at(-2) ?? '';
  const keep = labels.length >= 3 && last.length === 2 && SECOND_LEVEL.has(beforeLast) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

/**
 * A web address as it is stored and opened (rule R-CO-02): "example.com/about" -> "https://example.com/about". Null when it
 * is not an http or https address of a named site, so that nothing else (a script, a mail address) becomes a link.
 */
export function webAddress(text: string | null | undefined): string | null {
  const trimmed = (text ?? '').trim();
  if (trimmed === '' || /\s/.test(trimmed)) return null;
  const address = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!URL.canParse(address)) return null;
  const { protocol, hostname, username, password } = new URL(address);
  const named = /[^.]\.[^.]/.test(hostname);
  return (protocol === 'https:' || protocol === 'http:') && named && username === '' && password === '' ? address : null;
}

const LEGAL_SUFFIXES = /\b(ltd|limited|inc|incorporated|corp|corporation|llc|plc|gmbh|co|company|group|holdings|bm|b\.m)\b\.?/g;

/** Company name for duplicate checks: lower case, no legal suffixes, punctuation or Hebrew "בע"מ". */
export function normalizeName(name: string): string {
  return name.toLowerCase()
    .replace(/בע"?מ/g, '')
    .replace(/\(demo\)/g, '')
    .replace(LEGAL_SUFFIXES, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Canonical form of a source URL so the same page is stored once (no fragment, no trailing slash). */
export function normalizeUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.hostname = parsed.hostname.toLowerCase();
  const text = parsed.toString();
  return text.endsWith('/') && parsed.pathname !== '/' ? text.slice(0, -1) : text;
}

/** Digits only: "51-234567-8" and "512345678" are the same company number. Null when too short to be one. */
export function normalizeRegistry(number: string | null | undefined): string | null {
  if (typeof number !== 'string') return null;
  const digits = number.replace(/\D/g, '');
  return digits.length >= 6 ? digits : null;
}
