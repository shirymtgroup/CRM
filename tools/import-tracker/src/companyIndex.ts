// The snapshot's companies, found the way the companies part finds them: by name key (any of the company's name_keys)
// and by website domain (not a generic one such as linkedin.com). Shared by the funds and the excluded parts.
import { boardStatus, currentLead, normalizeDomain, normalizeName, type BoardStatus } from '@ymt/domain';
import { GENERIC_DOMAINS, num, str, type Snapshot } from './buildImport.ts';

type Row = Record<string, unknown>;

export interface CompanyIndex {
  companyById: Map<number, Row>;
  /** Ids of the companies that have this name key or (when given) this website domain, lowest first. */
  match(key: string, domain?: string | null): number[];
  /** Whether the company was matched by its name key (not only by its domain). */
  hasKey(companyId: number, key: string): boolean;
  /** The company's current lead (newest open, else newest), or null. */
  currentLeadOf(companyId: number): Row | null;
  /** What the board shows for the company in the snapshot. */
  boardOf(companyId: number): BoardStatus;
}

export function companyIndex(snapshot: Snapshot): CompanyIndex {
  const byKey = new Map<string, Set<number>>();
  const byDomain = new Map<string, Set<number>>();
  const add = (map: Map<string, Set<number>>, key: string | null, id: number) => {
    if (!key) return;
    map.set(key, (map.get(key) ?? new Set()).add(id));
  };
  const companyById = new Map<number, Row>();
  for (const company of snapshot.companies) {
    const id = num(company.id);
    companyById.set(id, company);
    const keys = Array.isArray(company.name_keys) && company.name_keys.length > 0 ? (company.name_keys as string[]) : [normalizeName(String(company.name))];
    for (const key of keys) add(byKey, key, id);
    const domain = normalizeDomain(str(company.website));
    if (domain && !GENERIC_DOMAINS.has(domain)) add(byDomain, domain, id);
  }
  const currentLeadOf = (companyId: number): Row | null => currentLead(snapshot.leads
    .filter((lead) => num(lead.company_id) === companyId)
    .map((lead) => ({ ...lead, id: num(lead.id), status: String(lead.status), created_at: String(lead.created_at) })));
  return {
    companyById,
    match(key, domain = null) {
      const ids = new Set([...(byKey.get(key) ?? []), ...(domain && !GENERIC_DOMAINS.has(domain) ? byDomain.get(domain) ?? [] : [])]);
      return [...ids].sort((a, b) => a - b);
    },
    hasKey: (companyId, key) => byKey.get(key)?.has(companyId) ?? false,
    currentLeadOf,
    boardOf(companyId) {
      const lead = currentLeadOf(companyId);
      return boardStatus(lead === null ? null : {
        status: String(lead.status), stage: str(lead.stage), close_reason: str(lead.close_reason), approach_step: str(lead.approach_step),
      });
    },
  };
}

/** What a part of the import promises about one company, checked by the rehearsal on the database afterwards. */
export interface CompanyExpectation {
  /** For messages: "Firm X (rows 2, 5)". */
  label: string;
  /** Snapshot id; null for a company the part creates (found afterwards by its name key). */
  companyId: number | null;
  nameKey: string;
  /** The board status the company must show afterwards. */
  board: BoardStatus;
  /** The reapproach value the company must have afterwards. */
  reapproach: string | null;
}

/** What the funds and excluded parts return; the companies part has its own (ImportResult). */
export interface PartResult {
  part: 'funds' | 'excluded';
  sql: string;
  report: string;
  totals: Record<string, number>;
  warnings: string[];
  importedAt: string;
  expectations: CompanyExpectation[];
  /** How many rows of each table the first run adds. */
  added: { companies: number; leads: number; contacts: number; activities: number; tasks: number };
  /** Contacts whose empty fields the first run fills (rows that change, not rows added). */
  contactsFilled: number;
}
