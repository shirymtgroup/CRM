// The words for why a search left a company out. The value comes from the database as text; an unknown one is shown as it is.

import { SKIP_REASONS } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';

export function skipReasonLabel(t: Translate, reason: string): string {
  const known = SKIP_REASONS.find((item) => item === reason);
  return known ? t(`skipReason.${known}` satisfies StringKey) : reason;
}
