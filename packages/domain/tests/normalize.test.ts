import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as domain from '../src/index.ts';
import { employeeBand, normalizeDomain, normalizeName, normalizeRegistry, normalizeUrl, revenueBand, webAddress } from '../src/index.ts';

describe('normalisation', () => {
  it('reduces a website to its registrable domain', () => {
    expect(normalizeDomain('https://shop.Example.co.il/about?x')).toBe('example.co.il');
    expect(normalizeDomain('www.acme.com')).toBe('acme.com');
    expect(normalizeDomain('sub.acme.io')).toBe('acme.io');
    expect([normalizeDomain(''), normalizeDomain(null), normalizeDomain('localhost'), normalizeDomain('http://[bad')]).toEqual([null, null, null, null]);
  });
  it('completes a web address, and refuses anything that is not one', () => {
    expect(webAddress(' example.com/about ')).toBe('https://example.com/about');
    expect(webAddress('http://www.example.co.il')).toBe('http://www.example.co.il');
    expect(webAddress('HTTPS://Example.com')).toBe('HTTPS://Example.com');
    for (const refused of [null, '', 'example', 'javascript:alert(1)', 'javascript://x.com/%0aalert(1)', 'mailto:a@example.com', 'ftp://example.com', 'two words.com', 'https://a:b@example.com']) {
      expect(webAddress(refused), String(refused)).toBeNull();
    }
  });
  it('strips legal suffixes, punctuation and the Hebrew company suffix from names', () => {
    expect(normalizeName('Acme Foods Ltd.')).toBe('acme foods');
    expect(normalizeName('אקמה בע"מ')).toBe('אקמה');
    expect(normalizeName('Acme-Tech (Demo) Group')).toBe('acme tech');
  });
  it('stores a page once: no fragment, no trailing slash', () => {
    expect(normalizeUrl('https://Example.com/News/#top')).toBe('https://example.com/News');
    expect(normalizeUrl('https://example.com/')).toBe('https://example.com/');
  });
  it('compares company numbers by their digits', () => {
    expect(normalizeRegistry('51-234567-8')).toBe('512345678');
    expect([normalizeRegistry('123'), normalizeRegistry(null)]).toEqual([null, null]);
  });
});

describe('size bands', () => {
  it('places headcount and revenue in YMT bands', () => {
    expect([employeeBand(9, 9), employeeBand(10, null), employeeBand(null, 1000)]).toEqual(['micro', 'small', 'enterprise']);
    expect([revenueBand(999_999, null), revenueBand(1_000_000, null), revenueBand(600_000_000, null)]).toEqual(['micro', 'small', 'enterprise']);
  });
  it('marks unknown and ranges that cross a boundary', () => {
    expect(employeeBand(null, null)).toBe('unknown');
    expect(employeeBand(40, 60)).toBe('spans_multiple');
  });
  it('refuses impossible values', () => {
    expect(() => employeeBand(60, 40)).toThrow(/Invalid range/);
    expect(() => employeeBand(0, 0)).toThrow(/No size band/);
  });
});

// The database is the last line of defence, so its allowed values must be the same lists the app uses. The migrations
// are read in order and the last definition of each list wins: a table dropped later loses its lists, a list written
// again (a new table, a column added later) replaces the old one.
describe('lists match the database constraints', () => {
  const migrations = path.join(import.meta.dirname, '..', '..', '..', 'supabase', 'migrations');
  const files = readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort();
  const lists = new Map<string, string[]>();
  const quoted = (text: string) => [...text.matchAll(/'([^']+)'/g)].map((found) => found[1] ?? '');

  for (const file of files) {
    const sql = readFileSync(path.join(migrations, file), 'utf8');
    const statements = [
      ...[...sql.matchAll(/create table public\.(\w+) \(([\s\S]*?)\n\);/g)].map((m) => ({ at: m.index, kind: 'create', table: m[1] ?? '', body: m[2] ?? '' })),
      ...[...sql.matchAll(/alter table public\.(\w+)([^;]*);/g)].map((m) => ({ at: m.index, kind: 'alter', table: m[1] ?? '', body: m[2] ?? '' })),
      ...[...sql.matchAll(/drop table ([^;]*);/g)].map((m) => ({ at: m.index, kind: 'drop', table: '', body: m[1] ?? '' })),
    ].sort((a, b) => a.at - b.at);
    for (const { kind, table, body } of statements) {
      if (kind === 'drop') {
        for (const [, dropped] of body.matchAll(/public\.(\w+)/g)) {
          for (const key of [...lists.keys()]) if (key.startsWith(`${dropped}.`)) lists.delete(key);
        }
        continue;
      }
      const columns = kind === 'create'
        ? body.matchAll(/\n\s+(\w+) [^\n]*?check \(\1 in \(([\s\S]*?)\)\)/g)
        : body.matchAll(/add column (\w+) [^,]*?check \(\1 in \(([\s\S]*?)\)\)/g);
      for (const [, column, values] of columns) lists.set(`${table}.${column}`, quoted(values ?? ''));
    }
  }
  const sql = files.map((file) => readFileSync(path.join(migrations, file), 'utf8')).join('\n');
  /** The last definition of a private.<name>(…) function. */
  const functionSql = (name: string) => {
    const found = [...sql.matchAll(new RegExp(`create (?:or replace )?function private\\.${name}\\(([\\s\\S]*?)\\n\\$\\$;`, 'g'))].at(-1);
    if (!found?.[1]) throw new Error(`Function private.${name} not found in the migrations`);
    return found[1];
  };
  const allowed = (table: string, column: string): string[] => {
    const found = lists.get(`${table}.${column}`);
    if (!found) throw new Error(`No value list for ${table}.${column}`);
    return found;
  };
  /** A list inside a jsonb check function: the values after `<expression> not in (`. */
  const allowedIn = (name: string, expression: string): string[] => {
    const body = functionSql(name);
    const at = body.indexOf(`${expression} not in (`);
    if (at < 0) throw new Error(`No value list for ${expression} in private.${name}`);
    const rest = body.slice(at + expression.length + ' not in ('.length);
    return quoted(rest.slice(0, rest.indexOf(')')));
  };

  const pairs: [string, string, readonly string[]][] = [
    ['companies', 'origin', domain.COMPANY_ORIGINS], ['companies', 'israel_connection', domain.ISRAEL_CONNECTIONS],
    ['companies', 'model_primary', domain.BUSINESS_MODELS], ['companies', 'model_secondary', domain.BUSINESS_MODELS],
    ['companies', 'sector', domain.SECTORS], ['companies', 'revenue_basis', domain.REVENUE_BASES],
    ['companies', 'export_proof', domain.EXPORT_PROOFS],
    ['contacts', 'department', domain.DEPARTMENTS], ['contacts', 'preferred_language', domain.LANGUAGES],
    ['contacts', 'preferred_channel', domain.PREFERRED_CHANNELS],
    ['contacts', 'status', domain.CONTACT_STATUSES], ['contacts', 'dismiss_reason', domain.DISMISS_REASONS],
    ['search_templates', 'status', domain.SEARCH_TEMPLATE_STATUSES], ['search_templates', 'default_deal_model', domain.DEAL_MODELS],
    ['evidence_sources', 'kind', domain.EVIDENCE_SOURCE_KINDS], ['search_sessions', 'status', domain.SEARCH_SESSION_STATUSES],
    ['leads', 'origin', domain.LEAD_ORIGINS], ['leads', 'status', domain.LEAD_STATUSES], ['leads', 'stage', domain.LEAD_STAGES],
    ['leads', 'relationship_role', domain.RELATIONSHIP_ROLES], ['leads', 'need_type', domain.NEED_TYPES],
    ['leads', 'evidence_check', domain.EVIDENCE_CHECKS], ['leads', 'verdict', domain.VERDICTS],
    ['leads', 'trigger_kind', domain.TRIGGER_KINDS], ['leads', 'subsector_fit', domain.SUBSECTOR_FITS],
    ['leads', 'decision_reason', domain.REJECT_REASONS], ['leads', 'deal_model', domain.DEAL_MODELS],
    ['leads', 'close_reason', domain.CLOSE_REASONS],
    ['exclusions', 'kind', domain.EXCLUSION_KINDS],
    ['drafts', 'kind', domain.DRAFT_KINDS], ['drafts', 'channel', domain.DRAFT_CHANNELS], ['drafts', 'language', domain.LANGUAGES],
    ['drafts', 'status', domain.DRAFT_STATUSES],
    ['activities', 'channel', domain.ACTIVITY_CHANNELS], ['activities', 'direction', domain.ACTIVITY_DIRECTIONS],
    ['meetings', 'status', domain.MEETING_STATUSES],
    ['offerings', 'line', domain.OFFERING_LINES], ['offerings', 'status', domain.OFFERING_STATUSES],
  ];
  it.each(pairs)('%s.%s', (table, column, list) => {
    expect(allowed(table, column)).toEqual([...list]);
  });

  it.each([
    ['valid_markets', 'e.key', domain.MARKETS],
    ['valid_markets', "coalesce(e.value ->> 'status', '')", domain.MARKET_STATUSES],
    ['valid_markets', "coalesce(e.value ->> 'fit', '')", domain.MARKET_FITS],
    ['valid_skipped', "coalesce(e ->> 'reason', '')", domain.SKIP_REASONS],
  ] as const)('jsonb: %s %s', (name, expression, list) => {
    expect(allowedIn(name, expression)).toEqual([...list]);
  });

  it('forgets the lists of dropped tables', () => {
    expect(() => allowed('lead_cards', 'status')).toThrow(/No value list/);
    expect(() => allowed('deals', 'stage')).toThrow(/No value list/);
    expect(() => allowedIn('valid_markets', 'nothing')).toThrow(/No value list/);
    expect(() => functionSql('no_such_function')).toThrow(/not found/);
  });

  it('the do-not-contact kinds are the address kinds of an exclusion', () => {
    expect(domain.DO_NOT_CONTACT_KINDS.every((kind) => (domain.EXCLUSION_KINDS as readonly string[]).includes(kind))).toBe(true);
  });
});
