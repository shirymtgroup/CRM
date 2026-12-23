// The company's status as the companies board shows it: the same words and the same colour, so the two screens agree.

import type { BoardStatus } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { boardStatusColor, boardStatusLabel } from '../boardStatus.ts';

export function StatusLabel({ status }: { status: BoardStatus }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: boardStatusColor(status) }} />
      <span className="truncate">{boardStatusLabel(t, status)}</span>
    </span>
  );
}
