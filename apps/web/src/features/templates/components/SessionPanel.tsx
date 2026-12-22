// One search session in a side panel: its counters, the leads it found and the companies it skipped, by reason.
// Read-only: the person's agent opens and closes sessions.

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { leadStatusLabel } from '@/features/leads/index.ts';
import { skipReasonLabel } from '@/features/reports/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import {
  AgentMark, ErrorBox, Loaded, Notice, PropertyList, Section, SidePanel, SkeletonRows, SourceLink, StatusBadge, statusTone, type PropertyItem,
} from '@/shared/ui/index.ts';
import { sessionLeadsQuery, type SkippedCompany, type TemplateSession } from '../api.ts';
import { sessionStatusLabel } from '../labels.ts';

/** Skipped companies grouped by reason, the largest group first. */
export function groupSkipped(skipped: readonly SkippedCompany[]): [string, SkippedCompany[]][] {
  const groups = new Map<string, SkippedCompany[]>();
  for (const company of skipped) groups.set(company.reason, [...(groups.get(company.reason) ?? []), company]);
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
}

function SessionBody({ session }: { session: TemplateSession }) {
  const { t } = useI18n();
  const format = useFormat();
  const leads = useQuery(sessionLeadsQuery(session.id));
  const properties: PropertyItem[] = [
    { key: 'status', label: t('templates.session.status'), value: <StatusBadge tone={statusTone('searchSession', session.status)}>{sessionStatusLabel(t, session.status)}</StatusBadge> },
    { key: 'by', label: t('templates.session.by'), value: <span className="flex items-center gap-2">{session.requester ?? '—'}{session.via_agent && <AgentMark>{t('templates.session.agent')}</AgentMark>}</span> },
    { key: 'version', label: t('templates.session.version'), value: session.version === null ? null : t('templates.versionShort', { version: session.version }) },
    { key: 'source', label: t('templates.session.source'), value: session.watch_list
      ? <Link to={`/lists/watch/${session.watch_list.id}`} className="text-link hover:underline"><bdi>{session.watch_list.name}</bdi></Link>
      : t('templates.session.openWeb') },
    { key: 'size', label: t('templates.session.size'), value: format.number(session.batch_size) },
    { key: 'checked', label: t('templates.session.checked'), value: format.number(session.companies_checked) },
    { key: 'found', label: t('templates.session.found'), value: format.number(session.candidates_found) },
    { key: 'cards', label: t('templates.session.cards'), value: format.number(session.cards_created) },
    { key: 'duplicates', label: t('templates.session.duplicates'), value: format.number(session.duplicates) },
    { key: 'finished', label: t('templates.session.finished'), value: session.finished_at ? format.dateTime(session.finished_at) : null },
  ];
  const groups = groupSkipped(session.skipped);
  return (
    <div className="flex flex-col gap-5">
      {session.error && <ErrorBox message={session.error} />}
      {session.summary && <Notice tone="agent"><span dir="auto" className="whitespace-pre-wrap">{session.summary}</span></Notice>}
      <PropertyList items={properties} />
      <Section title={t('templates.session.leads')}>
        <Loaded query={leads} skeleton={<SkeletonRows rows={2} />}>
          {(list) => (list.length === 0 ? <p className="text-sm text-subtle">{t('templates.session.noLeads')}</p> : (
            <ul className="divide-y divide-line rounded-card border border-line">
              {list.map((lead) => (
                <li key={lead.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <Link to={`/leads/${lead.id}`} dir="auto" className="min-w-0 flex-1 truncate font-medium text-link hover:underline">{lead.company?.name ?? lead.business_need}</Link>
                  <StatusBadge tone={statusTone('lead', lead.status)}>{leadStatusLabel(t, lead.status)}</StatusBadge>
                </li>
              ))}
            </ul>
          ))}
        </Loaded>
      </Section>
      <Section title={t('templates.session.skipped', { count: session.skipped.length })}>
        {groups.length === 0 ? <p className="text-sm text-subtle">{t('templates.session.noneSkipped')}</p> : (
          <div className="flex flex-col gap-3">
            {groups.map(([reason, companies]) => (
              <div key={reason}>
                <h3 className="mb-1 text-xs font-semibold text-muted">{skipReasonLabel(t, reason)} · {format.number(companies.length)}</h3>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {companies.map((company, index) => (
                    <li key={`${company.company_name}-${index}`} className="min-w-0">
                      <span className="font-medium"><bdi>{company.company_name}</bdi></span>
                      {company.website && <span dir="ltr" className="ms-2 text-xs text-subtle">{company.website}</span>}
                      {company.detail && <span dir="auto" className="block text-xs text-muted">{company.detail}</span>}
                      {company.source_url && <SourceLink href={company.source_url} />}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

export function SessionPanel({ session, onClose }: { session: TemplateSession | null; onClose: () => void }) {
  const { t } = useI18n();
  const format = useFormat();
  return (
    <SidePanel open={session !== null} onClose={onClose} title={session ? t('templates.session.title', { date: format.dateTime(session.created_at) }) : ''}>
      {session && <SessionBody key={session.id} session={session} />}
    </SidePanel>
  );
}
