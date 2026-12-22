import { LEAD_STAGES } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';

/** The word for a lead's stage. The value comes from the database as text; an unknown one is shown as it is. */
export function leadStageLabel(t: Translate, stage: string): string {
  const known = LEAD_STAGES.find((item) => item === stage);
  return known ? t(`leadStage.${known}` satisfies StringKey) : stage;
}
