// What is known about the company in the Asian markets (the company's `markets` value): one row per market with its
// status and a fit badge. Clicking a row edits status, fit and note; a market nothing is known about is one small button.

import { useId, useState, type SubmitEvent } from 'react';
import { Plus } from 'lucide-react';
import { MARKETS, MARKET_FITS, MARKET_STATUSES } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Badge, Button, Dialog, ErrorBox, FieldLabel, Section, Select, Textarea, useToast } from '@/shared/ui/index.ts';
import { saveCompanyMarket } from '../api.ts';
import { marketFitLabel, marketFitTone, marketLabel, marketStatusLabel } from '../labels.ts';
import type { CompanyMarkets, Market, MarketFit, MarketStatus } from '../types.ts';

export const MARKET_NOTE_MAX = 1000;

interface MarketsSectionProps {
  companyId: number;
  markets: CompanyMarkets;
}

interface Draft { market: Market; status: MarketStatus; fit: MarketFit; note: string }

export function MarketsSection({ companyId, markets }: MarketsSectionProps) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const known = MARKETS.filter((market) => markets[market] !== undefined);
  const save = useAction(saveCompanyMarket, { invalidates: [['companies'], ['leads', 'evidence'], ['leads', 'review']] });

  function edit(market: Market) {
    const row = markets[market];
    save.clearError();
    setInvalid(null);
    setDraft({
      market,
      status: MARKET_STATUSES.find((value) => value === row?.status) ?? 'unknown',
      fit: MARKET_FITS.find((value) => value === row?.fit) ?? 'unknown',
      note: row?.note ?? '',
    });
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!draft) return;
    if (draft.note.trim().length > MARKET_NOTE_MAX) {
      setInvalid(t('companies.tooLong', { field: t('companies.markets.note'), max: MARKET_NOTE_MAX }));
      return;
    }
    const saved = await save.run(companyId, draft);
    if (!saved) return;
    toast({ tone: 'success', title: t('toast.saved') });
    setDraft(null);
  }

  return (
    <Section title={t('companies.markets.title')}>
      {known.length > 0 && <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {known.map((market) => {
          const row = markets[market];
          const name = marketLabel(t, market);
          return (
            <li key={market}>
              <button
                type="button"
                aria-label={t('companies.markets.edit', { market: name })}
                onClick={() => edit(market)}
                className="grid min-h-10 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 text-start text-sm transition-colors transition-ui hover:bg-hover"
              >
                <b className="font-semibold text-fg">{name}</b>
                <span className={`min-w-0 truncate ${row ? 'text-muted' : 'text-subtle'}`}>
                  {row ? marketStatusLabel(t, row.status) : t('companies.marketStatus.unknown')}
                  {row?.note && <> · <bdi>{row.note}</bdi></>}
                </span>
                {row && row.fit !== 'unknown' ? <Badge tone={marketFitTone(row.fit)}>{marketFitLabel(t, row.fit)}</Badge> : <span />}
              </button>
            </li>
          );
        })}
      </ul>}
      {known.length < MARKETS.length && (
        <div className={`flex flex-wrap gap-1.5 ${known.length > 0 ? 'mt-2.5' : ''}`}>
          {MARKETS.filter((market) => !known.includes(market)).map((market) => (
            <Button key={market} size="sm" variant="secondary" icon={Plus} aria-label={t('companies.markets.edit', { market: marketLabel(t, market) })} onClick={() => edit(market)}>
              {marketLabel(t, market)}
            </Button>
          ))}
        </div>
      )}
      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft ? t('companies.markets.editTitle', { market: marketLabel(t, draft.market) }) : ''}
        footer={(
          <>
            <Button variant="secondary" offlineOk onClick={() => setDraft(null)}>{t('common.cancel')}</Button>
            <Button type="submit" form={formId} loading={save.busy} loadingLabel={t('common.saving')}>{t('common.save')}</Button>
          </>
        )}
      >
        {draft && (
          <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-3">
            <ErrorBox message={invalid ?? save.error} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldLabel label={t('companies.markets.status')} htmlFor={`${formId}-status`}>
                <Select id={`${formId}-status`} data-autofocus="true" value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: MARKET_STATUSES.find((value) => value === event.target.value) ?? 'unknown' })}>
                  {MARKET_STATUSES.map((value) => <option key={value} value={value}>{marketStatusLabel(t, value)}</option>)}
                </Select>
              </FieldLabel>
              <FieldLabel label={t('companies.markets.fit')} htmlFor={`${formId}-fit`}>
                <Select id={`${formId}-fit`} value={draft.fit}
                  onChange={(event) => setDraft({ ...draft, fit: MARKET_FITS.find((value) => value === event.target.value) ?? 'unknown' })}>
                  {MARKET_FITS.map((value) => <option key={value} value={value}>{marketFitLabel(t, value)}</option>)}
                </Select>
              </FieldLabel>
            </div>
            <FieldLabel label={t('companies.markets.note')} htmlFor={`${formId}-note`}>
              <Textarea id={`${formId}-note`} rows={3} value={draft.note} onChange={(event) => { setDraft({ ...draft, note: event.target.value }); setInvalid(null); }} />
            </FieldLabel>
          </form>
        )}
      </Dialog>
    </Section>
  );
}
