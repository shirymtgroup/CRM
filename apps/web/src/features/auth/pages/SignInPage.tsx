// Sign-in: the brand panel (logo, background, the flow in three lines) beside one button. On a phone the panel
// shrinks to a header above it.

import { CheckCircle2, Handshake, Lock, LogIn, Search } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, ErrorBox, usePageTitle } from '@/shared/ui/index.ts';
import { useAuth } from '../AuthProvider.tsx';

const FLOW = [['find', Search], ['approve', CheckCircle2], ['close', Handshake]] as const;

export function SignInPage() {
  const { t, language, setLanguage } = useI18n();
  const { signIn, signInError } = useAuth();
  const { run, busy, error } = useAction(signIn);
  usePageTitle(t('auth.signInWithGoogle'));

  return (
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[1.1fr_1fr]">
      <section aria-label={t('auth.brandPanel')} className="brand-hero relative flex flex-col justify-between overflow-hidden p-6 pt-[max(1.5rem,env(safe-area-inset-top))] lg:p-12">
        <img src="/brand/ymt-mark.svg" alt="" aria-hidden="true" className="login-mark pointer-events-none absolute start-1/2 top-[42%] w-[85%] max-w-[760px] -translate-x-1/2 -translate-y-1/2 rtl:translate-x-1/2 opacity-30 lg:opacity-40" />
        <div className="relative flex items-center gap-3">
          <img src="/brand/ymt-mark.svg" alt="" className="h-12 w-auto drop-shadow-sm lg:h-14" />
          <span className="text-3xl font-black tracking-tight text-[#0B1B33] lg:text-4xl">YMT</span>
        </div>
        <div className="relative mt-8 hidden max-w-md rounded-[16px] bg-white/75 p-6 shadow-e2 backdrop-blur-md lg:block">
          <p className="text-2xl font-bold leading-snug text-[#0B1B33]">{t('auth.heroTitle')}</p>
          <ol className="mt-5 space-y-3">
            {FLOW.map(([key, Icon], index) => (
              <li key={key} className="animate-rise flex items-center gap-3 text-[15px] font-medium text-[#1C3557]" style={{ animationDelay: `${120 * (index + 1)}ms` }}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-blue text-white"><Icon aria-hidden="true" size={18} /></span>
                {t(`auth.hero.${key}`)}
              </li>
            ))}
          </ol>
        </div>
      </section>
      <div className="relative flex items-center justify-center overflow-hidden p-4 sm:p-8">
        <img src="/brand/ymt-mark.svg" alt="" aria-hidden="true" className="pointer-events-none absolute -bottom-16 -end-24 w-[70%] max-w-[560px] opacity-[0.07]" />
        <div className="animate-rise relative w-full max-w-sm rounded-[16px] bg-surface p-6 shadow-e3 sm:p-8">
          <div className="mb-8 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-fg">{t('auth.welcome')}</h1>
              <p className="mt-1 text-[13px] text-subtle">{t('app.tagline')}</p>
            </div>
            <button type="button" lang={language === 'he' ? 'en' : 'he'} onClick={() => setLanguage(language === 'he' ? 'en' : 'he')} className="min-h-10 rounded-[6px] border border-line-strong px-3 text-xs font-semibold text-muted hover:bg-hover">
              {language === 'he' ? 'English' : 'עברית'}
            </button>
          </div>
          <ErrorBox message={error ?? signInError} />
          <Button icon={LogIn} className="w-full" loading={busy} loadingLabel={t('auth.redirecting')} onClick={() => { void run(); }}>
            {t('auth.signInWithGoogle')}
          </Button>
          <p className="mt-4 text-[13px] text-subtle">{t('auth.listedOnly')}</p>
          <p className="mt-6 flex items-start gap-2 text-[13px] text-subtle"><Lock aria-hidden="true" size={14} className="mt-0.5 shrink-0" />{t('auth.confidential')}</p>
        </div>
      </div>
    </main>
  );
}
