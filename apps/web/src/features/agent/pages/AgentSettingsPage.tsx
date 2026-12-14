// Settings › My agent (/settings/agent): the MCP server address, how to connect Claude, and the clients the person
// has approved, each with a way to take its access away.

import { useQuery } from '@tanstack/react-query';
import { Copy, Plug, Sparkles, Unplug } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Card, CheckList, EmptyState, ErrorBox, Loaded, Notice, PageBody, PageHeader, Section, useConfirm, useToast } from '@/shared/ui/index.ts';
import { grantsQuery, mcpServerUrl, revokeGrant, type AgentGrant } from '../api.ts';
import { AGENT_MAY, AGENT_MAY_NOT } from '../permissions.ts';

const STEPS = ['desktop', 'code', 'signIn', 'run'] as const;

function Address() {
  const { t } = useI18n();
  const toast = useToast();
  const address = mcpServerUrl();
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      toast({ tone: 'success', title: t('agent.settings.copied') });
    } catch {
      toast({ tone: 'error', title: t('agent.settings.copyFailed') });
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code dir="ltr" data-testid="mcp-address" className="min-w-0 flex-1 break-all rounded-[6px] border border-line bg-sunken px-3 py-2 text-sm text-fg">{address}</code>
      <Button icon={Copy} onClick={() => { void copy(); }}>{t('agent.settings.copy')}</Button>
    </div>
  );
}

function Grants() {
  const { t } = useI18n();
  const format = useFormat();
  const confirm = useConfirm();
  const toast = useToast();
  const grants = useQuery(grantsQuery());
  const revoke = useAction(async (clientId: string) => {
    await revokeGrant(clientId);
    return true;
  }, { invalidates: [['oauth', 'grants']] });

  async function onRevoke(grant: AgentGrant) {
    const name = grant.client.name || t('agent.consent.unnamedClient');
    const sure = await confirm({ title: t('agent.settings.revokeTitle', { client: name }), body: t('agent.settings.revokeBody'), confirmLabel: t('agent.settings.revoke'), tone: 'danger' });
    if (!sure) return;
    if (await revoke.run(grant.client.id)) toast({ tone: 'success', title: t('agent.settings.revoked', { client: name }) });
  }

  return (
    <Loaded query={grants}>
      {(rows) => (rows.length === 0
        ? <EmptyState icon={Plug} title={t('agent.settings.noClients')}>{t('agent.settings.noClientsHint')}</EmptyState>
        : (
          <>
            <ErrorBox message={revoke.error} />
            <ul aria-label={t('agent.settings.clients')} className="flex flex-col divide-y divide-line">
              {rows.map((grant) => (
                <li key={grant.client.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold text-fg"><bdi>{grant.client.name || t('agent.consent.unnamedClient')}</bdi></span>
                    <span className="block text-xs text-subtle">{t('agent.settings.approvedOn', { date: format.date(grant.granted_at) })}</span>
                  </span>
                  <Button variant="danger" size="sm" icon={Unplug} disabled={revoke.busy} onClick={() => { void onRevoke(grant); }}>{t('agent.settings.revoke')}</Button>
                </li>
              ))}
            </ul>
          </>
        ))}
    </Loaded>
  );
}

export function AgentSettingsPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('agent.settings.title')} breadcrumb={[{ label: t('nav.settings'), to: '/settings' }]} subtitle={t('agent.settings.subtitle')} />
      <PageBody>
        <div className="flex flex-col gap-4">
          <Card title={t('agent.settings.address')}>
            <p className="mb-3 text-sm text-muted">{t('agent.settings.addressHint')}</p>
            <Address />
          </Card>
          <Card title={t('agent.settings.connect')}>
            <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm text-fg">
              {STEPS.map((step) => <li key={step}>{t(`agent.settings.step.${step}`)}</li>)}
            </ol>
            <p className="mt-3 text-xs text-subtle">{t('agent.settings.codeCommand')}</p>
            <code dir="ltr" className="mt-1 block break-all rounded-[6px] border border-line bg-sunken px-3 py-2 text-xs text-fg">
              claude mcp add --transport http ymt-crm {mcpServerUrl()}
            </code>
          </Card>
          <Card title={t('agent.settings.rules')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Section title={t('agent.consent.may')}>
                <CheckList label={t('agent.consent.may')} passedLabel={t('agent.consent.allowed')} failedLabel={t('agent.consent.notAllowed')}
                  items={AGENT_MAY.map((key) => ({ key, label: t(`agent.may.${key}`), passed: true }))} />
              </Section>
              <Section title={t('agent.consent.mayNot')}>
                <CheckList label={t('agent.consent.mayNot')} passedLabel={t('agent.consent.allowed')} failedLabel={t('agent.consent.notAllowed')}
                  items={AGENT_MAY_NOT.map((key) => ({ key, label: t(`agent.mayNot.${key}`), passed: false }))} />
              </Section>
            </div>
            <Notice tone="agent" icon={Sparkles} className="mt-4">{t('agent.consent.marked')}</Notice>
          </Card>
          <Card title={t('agent.settings.clients')}>
            <Grants />
          </Card>
        </div>
      </PageBody>
    </>
  );
}
