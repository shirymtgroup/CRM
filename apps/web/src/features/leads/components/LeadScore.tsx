// The score of a lead: the ring, the tier, and the five parts with what each part's level means. Shared by the
// Review screen and the lead page.

import { SCORE_PARTS, type Score } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { ScoreParts, ScoreRing, TierBadge } from '@/shared/ui/index.ts';
import { scoreLevelLabel, scorePartLabel } from '../labels.ts';

interface LeadScoreCardProps {
  score: Score;
  className?: string;
}

/** Points with at most one decimal (a half-aged trigger gives 12.5). */
const points = (value: number) => Math.round(value * 10) / 10;

export function LeadScoreCard({ score, className = '' }: LeadScoreCardProps) {
  const { t } = useI18n();
  return (
    <div className={`rounded-card border border-line bg-surface p-3.5 ${className}`}>
      <div className="flex items-center gap-3">
        <ScoreRing score={score.total} label={t('score.ring', { score: score.total })} />
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <TierBadge tier={score.tier} label={t('score.tier', { tier: score.tier })} />
            {t('score.tier', { tier: score.tier })}
          </div>
          {score.deduction > 0 && <p className="mt-1 text-xs text-signal-fg">{t('score.deduction', { points: score.deduction })}</p>}
        </div>
      </div>
      <ScoreParts
        className="mt-3.5"
        parts={SCORE_PARTS.map((part) => ({ key: part, label: scorePartLabel(t, part), points: points(score.parts[part].points), max: score.parts[part].max }))}
      />
      <dl className="mt-3 flex flex-col gap-1 border-t border-line pt-2.5 text-xs">
        {SCORE_PARTS.map((part) => (
          <div key={part} className="flex gap-1.5">
            <dt className="sr-only">{scorePartLabel(t, part)}</dt>
            <dd className="text-subtle">{scoreLevelLabel(t, part, score.parts[part].level)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
