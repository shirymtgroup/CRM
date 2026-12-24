// Moving an accepted lead on: to another stage, won, or open again. Each asks first, reports how it went, and a stage
// move offers the way back. Shared by the lead page's header, stage tracker, next step and keyboard shortcuts.

import { LEAD_STAGES, type LeadStage } from '@ymt/domain';
import { leadStageLabel } from '@/features/flow/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useConfirm, useToast } from '@/shared/ui/index.ts';
import { closeLead, markInviteAccepted, reopenLead, setLeadStage, type LeadDetail } from '../api.ts';

/** What a change of a lead makes out of date. */
export const LEAD_CHANGE = [['leads'], ['companies'], ['activities'], ['exclusions']] as const;

export interface LeadProgress {
  /** The stages before and after the current one; undefined at the ends and for a lead that is not open. */
  previousStage: LeadStage | undefined;
  nextStage: LeadStage | undefined;
  moveTo: (stage: string) => Promise<void>;
  markWon: () => Promise<void>;
  reopen: () => Promise<void>;
  /** The connection request on LinkedIn was accepted. */
  acceptInvite: () => Promise<void>;
  moving: boolean;
  winning: boolean;
  reopening: boolean;
  accepting: boolean;
}

export function useLeadProgress(lead: Pick<LeadDetail, 'id' | 'company_id' | 'status' | 'stage'>): LeadProgress {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const move = useAction((stage: LeadStage) => setLeadStage(lead.id, stage), { invalidates: LEAD_CHANGE });
  const win = useAction(() => closeLead(lead.id, { outcome: 'won' }), { invalidates: LEAD_CHANGE });
  const reopening = useAction(() => reopenLead(lead.id), { invalidates: LEAD_CHANGE });
  const accept = useAction(() => markInviteAccepted(lead.company_id), { invalidates: LEAD_CHANGE });

  const open = lead.status === 'open';
  const current = LEAD_STAGES.find((stage) => stage === lead.stage);
  const position = current === undefined ? -1 : LEAD_STAGES.indexOf(current);

  /** Writes the stage. With `undoFrom`, the toast offers the way back (which itself cannot be undone). */
  async function writeStage(target: LeadStage, undoFrom?: LeadStage) {
    const moved = await move.run(target);
    if (!moved) {
      toast({ tone: 'error', title: t('leads.saveFailed') });
      return;
    }
    toast({
      tone: 'success',
      title: t('leads.moved', { stage: leadStageLabel(t, target) }),
      action: undoFrom ? { label: t('leads.undo'), onClick: () => { void writeStage(undoFrom); } } : undefined,
    });
  }

  return {
    previousStage: open && position > 0 ? LEAD_STAGES[position - 1] : undefined,
    nextStage: open && position >= 0 ? LEAD_STAGES[position + 1] : undefined,
    async moveTo(stage) {
      const target = LEAD_STAGES.find((value) => value === stage);
      if (!open || !target || target === current) return;
      const sure = await confirm({ title: t('leads.moveTitle', { stage: leadStageLabel(t, target) }), body: t('leads.moveBody'), confirmLabel: t('leads.moveConfirm') });
      if (sure) await writeStage(target, current);
    },
    async markWon() {
      if (!open) return;
      if (!(await confirm({ title: t('leads.wonConfirmTitle'), body: t('leads.wonConfirmBody'), confirmLabel: t('leads.markWon'), tone: 'success' }))) return;
      toast(await win.run() ? { tone: 'success', title: t('leads.wonToast') } : { tone: 'error', title: t('leads.saveFailed') });
    },
    async reopen() {
      toast(await reopening.run() ? { tone: 'success', title: t('leads.reopened') } : { tone: 'error', title: t('leads.saveFailed') });
    },
    async acceptInvite() {
      toast(await accept.run() ? { tone: 'success', title: t('leads.inviteAccepted') } : { tone: 'error', title: t('leads.saveFailed') });
    },
    moving: move.busy,
    winning: win.busy,
    reopening: reopening.busy,
    accepting: accept.busy,
  };
}
