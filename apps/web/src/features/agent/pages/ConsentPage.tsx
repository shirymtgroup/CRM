// /oauth/consent: Supabase Auth sends the browser here when a person's own Claude (or another MCP client) asks to
// work in the CRM as them. The person sees which client asks, where it returns to and what it may and may not do,
// then approves or denies. Outside the app shell: it is a step of someone else's sign-in.

import { useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { AgentMark, Button, Card, CheckList, DefinitionList, EmptyState, ErrorBox, Loaded, Notice, Section, usePageTitle } from '@/shared/ui/index.ts';
import { useAuth } from '@/features/auth/index.ts';
import { consentQuery, decideConsent, type ConsentRequest } from '../api.ts';
import { leaveTo } from '../leave.ts';
import { AGENT_MAY, AGENT_MAY_NOT } from '../permissions.ts';

const hostOf = (address: string): string => {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
};

function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-start justify-center bg-canvas p-4 pt-[max(2rem,env(safe-area-inset-top))] sm:p-8">
      <div className="w-full max-w-xl">{children}</div>
    </main>
  );
}

function Leaving({ to }: { to: string }) {
  const { t } = useI18n();
  useEffect(() => leaveTo(to), [to]);
  return <Notice tone="info">{t('agent.consent.returning')}</Notice>;
}

function Ask({ request }: { request: Extract<ConsentRequest, { kind: 'ask' }> }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const decide = useAction(decideConsent);
  const clientName = request.client.name || t('agent.consent.unnamedClient');

  async function onDecide(approve: boolean) {
    const address = await decide.run(request.authorizationId, approve);
    if (address) leaveTo(address);
  }

  return (
    <Card>
      <div className="mb-4 flex items-start gap-3">
        <ShieldCheck aria-hidden="true" size={28} className="mt-1 shrink-0 text-agent-fg" />
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-fg">{t('agent.consent.title', { client: clientName })}</h1>
          <p className="mt-1 text-sm text-muted">{t('agent.consent.intro')}</p>
        </div>
      </div>
      <DefinitionList items={[
        [t('agent.consent.client'), <bdi key="c">{clientName}</bdi>],
        ...(request.client.uri ? [[t('agent.consent.website'), <span key="w" dir="ltr">{hostOf(request.client.uri)}</span>] as const] : []),
        [t('agent.consent.returnsTo'), <span key="r" dir="ltr" className="break-all">{hostOf(request.redirectUri)}</span>],
        [t('agent.consent.as'), <span key="a" dir="ltr">{profile?.email ?? request.email}</span>],
      ]} />
      <Section title={t('agent.consent.may')} className="mt-5">
        <CheckList label={t('agent.consent.may')} passedLabel={t('agent.consent.allowed')} failedLabel={t('agent.consent.notAllowed')}
          items={AGENT_MAY.map((key) => ({ key, label: t(`agent.may.${key}`), passed: true }))} />
      </Section>
      <Section title={t('agent.consent.mayNot')} className="mt-4">
        <CheckList label={t('agent.consent.mayNot')} passedLabel={t('agent.consent.allowed')} failedLabel={t('agent.consent.notAllowed')}
          items={AGENT_MAY_NOT.map((key) => ({ key, label: t(`agent.mayNot.${key}`), passed: false }))} />
      </Section>
      <Notice tone="agent" className="mt-5">
        <AgentMark>{t('agent.mark')}</AgentMark> {t('agent.consent.marked')}
      </Notice>
      <p className="mt-3 text-xs text-subtle">{t('agent.consent.revokeHint')}</p>
      <ErrorBox message={decide.error} />
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" icon={X} disabled={decide.busy} onClick={() => { void onDecide(false); }}>{t('agent.consent.deny')}</Button>
        <Button variant="primary" icon={Check} loading={decide.busy} onClick={() => { void onDecide(true); }}>{t('agent.consent.approve')}</Button>
      </div>
    </Card>
  );
}

function Consent({ authorizationId }: { authorizationId: string }) {
  const request = useQuery(consentQuery(authorizationId));
  return (
    <Loaded query={request}>
      {(data) => (data.kind === 'done' ? <Leaving to={data.redirectUrl} /> : <Ask request={data} />)}
    </Loaded>
  );
}

export function ConsentPage() {
  const { t } = useI18n();
  usePageTitle(t('agent.consent.documentTitle'));
  const [params] = useSearchParams();
  const authorizationId = params.get('authorization_id');
  return (
    <Frame>
      {authorizationId
        ? <Consent authorizationId={authorizationId} />
        : <EmptyState icon={ShieldCheck} title={t('agent.consent.missingTitle')}>{t('agent.consent.missingHint')}</EmptyState>}
    </Frame>
  );
}
