// The board as a CSV file: the rows the board shows, in its order, with its columns. Dates as YYYY-MM-DD.

import { companyKindOf } from '@ymt/domain';
import { toCsv } from '@/shared/lib/csv.ts';
import type { Translate } from '@/shared/i18n/index.ts';
import type { CompanyListRow } from '../types.ts';
import { boardStatusLabel } from '@/features/leads/index.ts';
import { reapproachLabel } from './display.ts';
import { mandateLabel, type BoardPeople } from './model.ts';

export function boardCsv(rows: readonly CompanyListRow[], t: Translate, people: BoardPeople): string {
  // The board's column order (BoardGroup's BOARD_COLUMNS), with the client mark, the job title and the touches beside
  // the columns they belong to.
  const header = [
    t('companies.board.column.company'), t('companies.kind.label'), t('companies.client'), t('companies.board.column.status'), t('companies.board.column.owner'),
    t('companies.board.column.nextStep'), t('companies.board.column.nextDate'), t('companies.board.column.reapproach'),
    t('companies.board.column.contact'), t('contacts.field.jobTitle'), t('companies.board.column.lastTouch'), t('companies.drawer.touches'),
    t('companies.board.column.mandate'), t('companies.board.column.segment'),
  ];
  const lines = rows.map((row) => [
    row.name, t(`companies.kind.${companyKindOf(row.kind)}`), row.is_client ? t('companies.client') : '', boardStatusLabel(t, row.board_status), row.owner_id === null ? '' : people.name(row.owner_id),
    row.next_step?.description ?? '', row.next_step?.due_date ?? '', row.reapproach === null ? '' : reapproachLabel(t, row.reapproach),
    row.main_contact?.full_name ?? '', row.main_contact?.job_title ?? '', row.last_touch_at?.slice(0, 10) ?? '', row.touches,
    mandateLabel(row.search_template_codes), row.industry,
  ]);
  // The byte-order mark makes spreadsheet programs read Hebrew correctly.
  return String.fromCharCode(0xfeff) + toCsv(header, lines);
}
