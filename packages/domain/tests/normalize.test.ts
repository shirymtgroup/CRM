import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as domain from '../src/index.ts';
import { employeeBand, normalizeDomain, normalizeName, normalizeRegistry, normalizeUrl, revenueBand } from '../src/index.ts';

describe('normalisation', () => {
  it('reduces a website to its registrable domain', () => {
    expect(normalizeDomain('https://shop.Example.co.il/about?x')).toBe('example.co.il');
    expect(normalizeDomain('www.acme.com')).toBe('acme.com');
    expect(normalizeDomain('sub.acme.io')).toBe('acme.io');
    expect([normalizeDomain(''), normalizeDomain(null), normalizeDomain('localhost'), normalizeDomain('http://[bad')]).toEqual([null, null, null, null]);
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

// The database is the last line of defence, so its allowed values must be the same lists the app uses.
describe('lists match the database constraints', () => {
  const migrations = path.join(import.meta.dirname, '..', '..', '..', 'supabase', 'migrations');
  const sql = readdirSync(migrations).sort().map((file) => readFileSync(path.join(migrations, file), 'utf8')).join('\n');
  const tableSql = (table: string) => {
    const match = new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`).exec(sql);
    if (!match?.[1]) throw new Error(`Table ${table} not found in the migrations`);
    return match[1];
  };
  const allowed = (table: string, column: string): string[] => {
    const match = new RegExp(`\\n\\s+${column} [^\\n]*?check \\(${column} in \\(([\\s\\S]*?)\\)\\)`).exec(tableSql(table));
    if (!match?.[1]) throw new Error(`No value list for ${table}.${column}`);
    return [...match[1].matchAll(/'([^']+)'/g)].map((found) => found[1] ?? '');
  };

  const pairs: [string, string, readonly string[]][] = [
    ['companies', 'origin', domain.COMPANY_ORIGINS], ['companies', 'israel_connection', domain.ISRAEL_CONNECTIONS],
    ['companies', 'model_primary', domain.BUSINESS_MODELS], ['companies', 'model_secondary', domain.BUSINESS_MODELS],
    ['companies', 'sector', domain.SECTORS], ['companies', 'revenue_basis', domain.REVENUE_BASES],
    ['companies', 'export_proof', domain.EXPORT_PROOFS],
    ['contacts', 'department', domain.DEPARTMENTS], ['contacts', 'preferred_language', domain.LANGUAGES],
    ['contacts', 'preferred_channel', domain.PREFERRED_CHANNELS],
    ['search_templates', 'status', domain.SEARCH_TEMPLATE_STATUSES], ['search_templates', 'default_deal_model', domain.DEAL_MODELS],
    ['evidence_sources', 'kind', domain.EVIDENCE_SOURCE_KINDS], ['search_sessions', 'status', domain.SEARCH_SESSION_STATUSES],
    ['lead_cards', 'relationship_role', domain.RELATIONSHIP_ROLES], ['lead_cards', 'need_type', domain.NEED_TYPES],
    ['lead_cards', 'evidence_check', domain.EVIDENCE_CHECKS], ['lead_cards', 'verdict', domain.VERDICTS],
    ['lead_cards', 'trigger_kind', domain.TRIGGER_KINDS], ['lead_cards', 'subsector_fit', domain.SUBSECTOR_FITS],
    ['lead_cards', 'status', domain.REVIEW_STATUSES], ['lead_cards', 'decision_reason', domain.REJECT_REASONS],
    ['company_markets', 'market', domain.MARKETS], ['company_markets', 'status', domain.MARKET_STATUSES],
    ['company_markets', 'fit', domain.MARKET_FITS],
    ['suggested_contacts', 'status', domain.SUGGESTED_CONTACT_STATUSES], ['suggested_contacts', 'dismiss_reason', domain.DISMISS_REASONS],
    ['skipped_companies', 'reason', domain.SKIP_REASONS],
    ['deals', 'status', domain.DEAL_STATUSES], ['deals', 'deal_model', domain.DEAL_MODELS], ['deals', 'close_reason', domain.CLOSE_REASONS],
    ['drafts', 'kind', domain.DRAFT_KINDS], ['drafts', 'channel', domain.DRAFT_CHANNELS], ['drafts', 'language', domain.LANGUAGES],
    ['drafts', 'status', domain.DRAFT_STATUSES],
    ['activities', 'channel', domain.ACTIVITY_CHANNELS], ['activities', 'direction', domain.ACTIVITY_DIRECTIONS],
    ['meetings', 'status', domain.MEETING_STATUSES], ['do_not_contact_entries', 'kind', domain.DO_NOT_CONTACT_KINDS],
    ['offerings', 'line', domain.OFFERING_LINES], ['offerings', 'status', domain.OFFERING_STATUSES],
  ];
  it.each(pairs)('%s.%s', (table, column, list) => {
    expect(allowed(table, column)).toEqual([...list]);
  });
});
