// One search template: what it looks for, the prompt to give your agent, how its searches went, its versions and its
// settings. The search itself runs in the person's own Claude (step 4); found leads appear in Review at once.

import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy, Download, Pause, Play, Search, Sparkles, Target } from 'lucide-react';
import { offeringsQuery } from '@/features/leads/index.ts';
import { ALL_TIME_FROM, researchMetricsQuery, sumOf, topReason } from '@/features/reports/api.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import {
  Badge, Button, ButtonLink, EmptyState, Loaded, NextStep, PageBody, PageHeader, RecordLayout, Section, Skeleton, SkeletonRows, StatTile,
  StatusBadge, statusTone, useToast,
} from '@/shared/ui/index.ts';
import { setTemplateStatus, templateDetailQuery, templateSessionsQuery, type TemplateDetail, type TemplateSession, type TemplateVersion } from '../api.ts';
import { CriteriaSections } from '../components/CriteriaSections.tsx';
import { SessionPanel } from '../components/SessionPanel.tsx';
import { TemplateSettings } from '../components/TemplateSettings.tsx';
import { VersionPanel } from '../components/VersionPanel.tsx';
import { sessionStatusLabel, skipReasonLabel, templateStatusLabel } from '../labels.ts';
import { agentPrompt, promptMarkdown } from '../prompt.ts';

function RecordSkeleton() {
  return (
    <div className="flex flex-col gap-5 p-4 md:p-6">
      <div className="flex items-center gap-3.5"><Skeleton className="h-10 w-10 rounded-card" /><Skeleton className="h-6 w-64" /></div>
      <Skeleton className="h-24 w-full" />
      <SkeletonRows rows={6} />
    </div>
  );
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function Sessions({ sessions, onOpen }: { sessions: readonly TemplateSession[]; onOpen: (session: TemplateSession) => void }) {
  const { t } = useI18n();
  const format = useFormat();
  if (sessions.length === 0) return <p className="rounded-card border border-dashed border-line-strong bg-surface p-3 text-sm text-subtle">{t('templates.noSessions')}</p>;
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface">
      {sessions.map((session) => (
        <li key={session.id}>
          <button type="button" className="flex w-full items-start gap-2.5 px-3 py-2.5 text-start text-sm hover:bg-sunken" onClick={() => onOpen(session)}>
            <Sparkles aria-hidden="true" size={14} className="mt-0.5 shrink-0 text-agent-fg" />
            <span className="min-w-0 flex-1">
              <b className="block font-semibold">{format.dateTime(session.created_at)}</b>
              <span className="block text-xs text-subtle">
                {t('templates.sessionLine', { cards: session.cards_created, skipped: session.skipped.length })}
                {session.version !== null && ` · ${t('templates.versionShort', { version: session.version })}`}
              </span>
            </span>
            {session.status !== 'finished' && <StatusBadge tone={statusTone('searchSession', session.status)}>{sessionStatusLabel(t, session.status)}</StatusBadge>}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Versions({ versions, currentId, onOpen }: { versions: readonly TemplateVersion[]; currentId: number | null; onOpen: (version: TemplateVersion) => void }) {
  const { t } = useI18n();
  const format = useFormat();
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface">
      {versions.map((version) => (
        <li key={version.id}>
          <button type="button" className="flex w-full items-start gap-2.5 px-3 py-2.5 text-start text-sm hover:bg-sunken" onClick={() => onOpen(version)}>
            <span className="sr-only">{t('templates.versionWord')}</span>
            <span className={`tabular flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-2xs font-bold ${version.id === currentId ? 'bg-primary text-on-primary' : 'bg-sunken text-muted'}`}>{version.version}</span>
            <span className="min-w-0 flex-1">
              <b dir="auto" className="block truncate font-semibold">{version.change_note}</b>
              <span className="block text-xs text-subtle">
                {version.creator ?? t('templates.system')} · {format.date(version.created_at)}{version.id === currentId && ` · ${t('templates.current')}`}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function TemplateRecord({ template }: { template: TemplateDetail }) {
  const { t, language } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const sessions = useQuery(templateSessionsQuery(template.id));
  const offerings = useQuery(offeringsQuery());
  const metrics = useQuery(researchMetricsQuery({ from: ALL_TIME_FROM, to: todayUtc() }));
  const [openSession, setOpenSession] = useState<TemplateSession | null>(null);
  const [openVersion, setOpenVersion] = useState<TemplateVersion | null>(null);
  const status = useAction(async (next: 'active' | 'paused') => {
    try {
      return await setTemplateStatus(template.id, next);
    } catch (error) {
      // A refused change is a toast with the database's reason, kept until it is closed.
      toast({ tone: 'error', title: t('templates.statusFailed'), body: error instanceof Error ? error.message : undefined, duration: 0 });
      throw error;
    }
  }, { invalidates: [['search_templates'], ['leads', 'metrics']] });

  const current = template.versions.find((version) => version.id === template.current_version_id) ?? template.versions[0] ?? null;
  const row = metrics.data?.find((item) => item.search_template_id === template.id);
  const paused = template.status !== 'active';
  const prompt = agentPrompt(template);
  const skipped = row ? sumOf(row.skip_reasons) : 0;
  const commonSkip = row ? topReason(row.skip_reasons) : null;
  const offeringList = offerings.data ?? [];

  async function changeStatus(next: 'active' | 'paused') {
    const saved = await status.run(next);
    if (saved) toast({ tone: 'success', title: next === 'active' ? t('templates.resumed') : t('templates.paused') });
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      toast({ tone: 'success', title: t('templates.promptCopied') });
    } catch {
      toast({ tone: 'error', title: t('templates.copyFailed') });
    }
  }

  function exportPrompt() {
    if (!current) return;
    const names = new Map(offeringList.map((offering) => [offering.code, language === 'he' ? offering.name_he : offering.name_en]));
    download(`${template.code}-prompt.md`, promptMarkdown({
      template: { ...template, owner: template.owner?.display_name ?? null }, version: current.version, criteria: current.criteria, offerings: names,
    }), 'text/markdown;charset=utf-8');
  }

  const noOwner = template.owner_id === null;
  const statusButton = paused
    ? <Button icon={Play} loading={status.busy} disabled={noOwner || current === null} disabledReason={noOwner ? t('templates.activeNeedsOwner') : t('templates.noCriteria')}
      onClick={() => { void changeStatus('active'); }}>{t('templates.resume')}</Button>
    : <Button variant="secondary" icon={Pause} loading={status.busy} onClick={() => { void changeStatus('paused'); }}>{t('templates.pause')}</Button>;

  return (
    <>
      <PageHeader
        title={`${template.code} · ${template.name}`}
        breadcrumb={[{ label: t('nav.searchTemplates'), to: '/search' }]}
        actions={(
          <>
            <Button variant="secondary" icon={Download} disabled={current === null} disabledReason={t('templates.noCriteria')} onClick={exportPrompt}>{t('templates.export')}</Button>
            {statusButton}
          </>
        )}
      />
      <RecordLayout
        railLabel={t('templates.rail')}
        rail={(
          <>
            <Section title={t('templates.sessions')}>
              <Loaded query={sessions} skeleton={<SkeletonRows rows={3} />}>{(list) => <Sessions sessions={list} onOpen={setOpenSession} />}</Loaded>
            </Section>
            <Section title={t('templates.versions')}>
              <Versions versions={template.versions} currentId={template.current_version_id} onOpen={setOpenVersion} />
            </Section>
            <Section title={t('templates.settings')}><TemplateSettings template={template} /></Section>
          </>
        )}
      >
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary"><Target aria-hidden="true" size={20} /></span>
          <div className="min-w-0">
            <h2 dir="auto" className="tight text-2xl font-bold">{template.name}</h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
              <Badge><bdi dir="ltr">{template.code}</bdi></Badge>
              <StatusBadge tone={statusTone('searchTemplate', template.status)}>{templateStatusLabel(t, template.status)}</StatusBadge>
              {current && <span>{t('templates.versionUpdated', { version: current.version, date: format.date(current.created_at) })}</span>}
              <span aria-hidden="true">·</span>
              <span>{template.owner ? t('templates.ownerIs', { name: template.owner.display_name }) : t('templates.noOwner')}</span>
            </p>
          </div>
        </div>

        {paused
          ? (
            <NextStep tone="wait" icon={Pause} eyebrow={t('templates.runEyebrow')} title={t('templates.pausedTitle')} action={statusButton}>
              {noOwner ? t('templates.pausedNoOwner') : t('templates.pausedHelp')}
            </NextStep>
          )
          : (
            <NextStep tone="agent" icon={Sparkles} eyebrow={t('templates.runEyebrow')} title={t('templates.runTitle')}
              action={<Button size="lg" icon={Copy} onClick={() => { void copyPrompt(); }}>{t('templates.copyPrompt')}</Button>}>
              <span className="block">{t('templates.runHelp')}</span>
              <code dir="ltr" className="mt-2 block whitespace-pre-wrap rounded-control bg-surface px-2 py-1.5 text-start font-mono text-xs text-fg ring-1 ring-inset ring-agent-line">{prompt}</code>
            </NextStep>
          )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label={t('templates.stat.found')} value={row?.leads_created ?? 0} detail={t('templates.stat.inSessions', { count: row?.sessions ?? 0 })} />
          <StatTile label={t('templates.stat.rate')} value={row?.acceptance_rate === null || row === undefined ? 0 : Math.round(row.acceptance_rate * 100)}
            detail={row && row.reviewed > 0 ? t('templates.stat.rateDetail', { accepted: row.accepted, reviewed: row.reviewed }) : t('templates.stat.noneDecided')} />
          <StatTile label={t('templates.stat.waiting')} value={row?.pending ?? 0} attention={(row?.pending ?? 0) > 0} to="/review"
            detail={(row?.pending ?? 0) > 0 ? t('templates.stat.goReview') : undefined} />
          <StatTile label={t('templates.stat.skipped')} value={skipped}
            detail={commonSkip ? t('templates.stat.mostly', { reason: skipReasonLabel(t, commonSkip) }) : undefined} />
        </div>

        {current
          ? <CriteriaSections key={current.id} templateId={template.id} version={current.version} criteria={current.criteria} offerings={offeringList} />
          : <EmptyState icon={Search} title={t('templates.noCriteria')} />}
      </RecordLayout>
      <SessionPanel session={openSession} onClose={() => setOpenSession(null)} />
      <VersionPanel version={openVersion} current={openVersion?.id === template.current_version_id} offerings={offeringList}
        onClose={() => setOpenVersion(null)} onCurrent={() => setOpenVersion(current)} />
    </>
  );
}

export function TemplatePage() {
  const { t } = useI18n();
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const template = useQuery({ ...templateDetailQuery(valid ? id : 0), enabled: valid });
  const notFound = (
    <>
      <PageHeader title={t('templates.notFound')} breadcrumb={[{ label: t('nav.searchTemplates'), to: '/search' }]} />
      <EmptyState icon={Target} title={t('templates.notFound')} action={<ButtonLink to="/search">{t('templates.backToList')}</ButtonLink>} />
    </>
  );
  return (
    <PageBody layout="flush">
      {valid
        ? <Loaded query={template} skeleton={<RecordSkeleton />}>{(data) => (data === null ? notFound : <TemplateRecord key={data.id} template={data} />)}</Loaded>
        : notFound}
    </PageBody>
  );
}
