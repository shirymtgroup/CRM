// One change a person makes on the board or in its side panel: how it shows at once (applyEdit, on the cached row) and
// which write it is (runEdit, through ../api.ts). The status goes through the database gate, the owner through
// assign_lead when there is a lead, the next step through the company's next-step task, the rest straight to the company.

import type { TrackerStatus } from '@ymt/domain';
import { completeNextStep, saveNextStep, setCompanyOwner, setNextStepDate, setTrackerStatus, updateCompany } from '../api.ts';
import type { CompanyBoardChanges, CompanyListRow } from '../types.ts';

export type BoardEdit =
  | { kind: 'status'; status: TrackerStatus }
  | { kind: 'owner'; ownerId: string | null }
  | { kind: 'fields'; changes: CompanyBoardChanges }
  | { kind: 'nextStep'; text: string }
  | { kind: 'nextDate'; date: string | null }
  | { kind: 'nextDone' };

/** The id a next step has on screen until the database gives it one. */
export const PENDING_TASK_ID = 0;

/** The company has a next-step task the database knows (not one still being saved): its date can be set, it can be marked done. */
export const hasSavedNextStep = (row: Pick<CompanyListRow, 'next_step'>): boolean => row.next_step !== null && row.next_step.id !== PENDING_TASK_ID;

/** The row as it will be once the edit is saved, shown before the database answers. `me` is the signed-in person. */
export function applyEdit(row: CompanyListRow, edit: BoardEdit, me: string): CompanyListRow {
  switch (edit.kind) {
    case 'status': return { ...row, board_status: edit.status };
    case 'owner': {
      // A lead always keeps an owner (assign_lead needs one), so "unassigned" only clears the company's own owner.
      const leadOwner = row.current_lead === null ? null : (edit.ownerId ?? row.current_lead.owner_id);
      return {
        ...row,
        outreach_owner_id: edit.ownerId,
        owner_id: row.current_lead === null ? edit.ownerId : leadOwner,
        current_lead: row.current_lead === null ? null : { ...row.current_lead, owner_id: leadOwner },
      };
    }
    case 'fields': {
      const { reapproach, ...rest } = edit.changes;
      return { ...row, ...rest, ...(reapproach === undefined ? {} : { reapproach }) } as CompanyListRow;
    }
    case 'nextStep': {
      const description = edit.text.trim();
      if (description === '') return row;
      return {
        ...row,
        next_step: row.next_step === null
          ? { id: PENDING_TASK_ID, description, due_date: null, assignee_id: row.owner_id ?? me }
          : { ...row.next_step, description },
      };
    }
    case 'nextDate': return row.next_step === null ? row : { ...row, next_step: { ...row.next_step, due_date: edit.date } };
    case 'nextDone': return { ...row, next_step: null };
  }
}

/** Writes the edit. `row` is the company as it was before the edit. */
export async function runEdit(row: CompanyListRow, edit: BoardEdit, me: string): Promise<unknown> {
  switch (edit.kind) {
    case 'status': return setTrackerStatus(row.id, edit.status);
    case 'owner': return setCompanyOwner(row, edit.ownerId);
    case 'fields': return updateCompany(row.id, edit.changes);
    case 'nextStep': return saveNextStep(row, edit.text, me);
    case 'nextDate': return setNextStepDate(row, edit.date);
    case 'nextDone': return completeNextStep(row);
  }
}
