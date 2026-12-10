// Promise-based confirm() and prompt() that replace window.confirm and window.prompt.

import { createContext, useCallback, useContext, useMemo, useState, type HTMLInputTypeAttribute, type ReactNode } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Button, type ButtonVariant } from './Button.tsx';
import { Dialog } from './Dialog.tsx';

export interface ConfirmOptions {
  title: string;
  /** States the consequence of confirming. */
  body?: ReactNode;
  confirmLabel: string;
  tone?: ButtonVariant;
}

export interface PromptOptions extends ConfirmOptions {
  label: string;
  inputType?: HTMLInputTypeAttribute;
  /** Shortest accepted answer. Default 1. */
  minLength?: number;
  /** Explains a disabled confirm button while the answer is too short. */
  invalidReason?: string;
}

type Request =
  | (ConfirmOptions & { kind: 'confirm'; resolve: (confirmed: boolean) => void })
  | (PromptOptions & { kind: 'prompt'; resolve: (answer: string | null) => void });

interface Ask {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
}

const ConfirmContext = createContext<Ask | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [request, setRequest] = useState<Request | null>(null);
  const [value, setValue] = useState('');

  const confirm = useCallback<Ask['confirm']>((options) => new Promise((resolve) => {
    setRequest({ ...options, kind: 'confirm', resolve });
  }), []);
  const prompt = useCallback<Ask['prompt']>((options) => new Promise((resolve) => {
    setValue('');
    setRequest({ ...options, kind: 'prompt', resolve });
  }), []);
  const ask = useMemo<Ask>(() => ({ confirm, prompt }), [confirm, prompt]);

  function cancel() {
    if (request?.kind === 'confirm') request.resolve(false);
    if (request?.kind === 'prompt') request.resolve(null);
    setRequest(null);
  }

  function accept() {
    if (request?.kind === 'confirm') request.resolve(true);
    if (request?.kind === 'prompt') request.resolve(value);
    setRequest(null);
  }

  const promptInvalid = request?.kind === 'prompt' && value.length < (request.minLength ?? 1);

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <Dialog
        open={request !== null}
        onClose={cancel}
        title={request?.title ?? ''}
        description={request?.body}
        footer={request && (
          <>
            <Button variant="secondary" offlineOk onClick={cancel}>{t('common.cancel')}</Button>
            <Button
              variant={request.tone ?? 'primary'}
              solid={request.tone === 'danger'}
              disabled={promptInvalid}
              disabledReason={request.kind === 'prompt' && promptInvalid ? request.invalidReason : undefined}
              onClick={accept}
              data-autofocus={request.kind === 'prompt' ? undefined : 'true'}
            >
              {request.confirmLabel}
            </Button>
          </>
        )}
      >
        {request?.kind === 'prompt' && (
          <label className="block text-xs font-medium text-muted">
            {request.label}
            <input
              data-autofocus="true"
              type={request.inputType ?? 'text'}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="mt-1 min-h-10 w-full rounded-control border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-normal text-fg hover:border-subtle focus-visible:outline-offset-0 md:min-h-8"
            />
          </label>
        )}
      </Dialog>
    </ConfirmContext.Provider>
  );
}

function useAsk(): Ask {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useConfirm/usePrompt must be used inside ConfirmProvider');
  return ask;
}

/** confirm({ title, body, confirmLabel, tone }) → Promise<boolean>. */
export function useConfirm(): Ask['confirm'] {
  return useAsk().confirm;
}

/** prompt({ title, label, confirmLabel, inputType, minLength, invalidReason }) → Promise<string | null>. */
export function usePrompt(): Ask['prompt'] {
  return useAsk().prompt;
}
