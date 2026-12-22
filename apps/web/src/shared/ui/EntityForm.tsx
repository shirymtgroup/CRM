// Declarative form used for every create/edit screen, so field handling lives in exactly one place.
//
// Validation: required fields are checked in the browser (focus moves to the first missing one);
// an error message that starts with a field name ("email must be …") is shown under that field.

import { useId, useState, type SubmitEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button } from './Button.tsx';
import { ErrorBox } from './Feedback.tsx';
import { InfoTip } from './InfoTip.tsx';
import { useToast } from './Toast.tsx';

export const INPUT_CLASS = 'w-full min-h-10 md:min-h-8 rounded-control border bg-surface px-2.5 py-1.5 text-sm text-fg placeholder:text-subtle transition-colors transition-ui hover:border-subtle focus-visible:outline-offset-0';
const VALID_BORDER = 'border-line-strong';
const INVALID_BORDER = 'border-danger-fg';

export type FieldType = 'text' | 'textarea' | 'number' | 'email' | 'url' | 'date' | 'datetime' | 'select' | 'checkbox' | 'password';

export interface FieldOption {
  value: string;
  label: string;
}

export interface Field<Name extends string = string> {
  name: Name;
  label: string;
  type: FieldType;
  required?: boolean;
  /** For type "select". */
  options?: readonly FieldOption[];
  /** Spans both columns. */
  wide?: boolean;
  placeholder?: string;
  help?: string;
  /** Longer explanation behind a "?" next to the label. */
  info?: ReactNode;
  min?: number;
  max?: number;
  rows?: number;
  /** Sits behind "More details". */
  advanced?: boolean;
}

/** What an input holds: text for every type except a checkbox. */
export type FormValue = string | boolean;
export type FormState<Name extends string> = Record<Name, FormValue>;
/** What is stored: empty text becomes null, numbers are numbers, date-times are ISO strings (UTC). */
export type StoredValue = string | number | boolean | null;
export type StoredValues<Name extends string> = Record<Name, StoredValue>;

/** ISO (UTC) → value for <input type="datetime-local"> in the browser's local time. */
export function isoToLocalInput(iso: string): string {
  const date = new Date(iso);
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function toFormValue(field: Field, value: StoredValue | undefined): FormValue {
  if (field.type === 'checkbox') return Boolean(value);
  if (value === null || value === undefined) return '';
  if (field.type === 'datetime') return isoToLocalInput(String(value));
  return String(value);
}

function toStoredValue(field: Field, value: FormValue): StoredValue {
  if (typeof value === 'boolean') return value;
  if (value === '') return null;
  if (field.type === 'number') return Number(value);
  if (field.type === 'datetime') return new Date(value).toISOString();
  return value;
}

export function initialFormState<Name extends string>(
  fields: readonly Field<Name>[],
  initial: Partial<Record<Name, StoredValue | undefined>>,
): FormState<Name> {
  return Object.fromEntries(fields.map((field) => [field.name, toFormValue(field, initial[field.name])])) as FormState<Name>;
}

export function formToApi<Name extends string>(fields: readonly Field<Name>[], state: FormState<Name>): StoredValues<Name> {
  return Object.fromEntries(fields.map((field) => [field.name, toStoredValue(field, state[field.name])])) as StoredValues<Name>;
}

interface FieldInputProps {
  field: Field;
  value: FormValue;
  onChange: (value: FormValue) => void;
  inputId: string;
  /** Id of the error or help text under the input, when there is one. */
  errorId?: string;
  invalid?: boolean;
}

export function FieldInput({ field, value, onChange, inputId, errorId, invalid = false }: FieldInputProps) {
  const common = {
    id: inputId,
    name: field.name,
    placeholder: field.placeholder,
    'aria-required': field.required ? true : undefined,
    'aria-invalid': invalid ? true : undefined,
    'aria-describedby': errorId,
  };
  const className = `${INPUT_CLASS} ${invalid ? INVALID_BORDER : VALID_BORDER}`;
  const text = typeof value === 'string' ? value : '';
  switch (field.type) {
    case 'textarea':
      return <textarea {...common} rows={field.rows ?? 4} className={`${className} text-md`} value={text} onChange={(event) => onChange(event.target.value)} />;
    case 'select':
      return (
        <select {...common} className={className} value={text} onChange={(event) => onChange(event.target.value)}>
          <option value="" disabled={field.required}>—</option>
          {(field.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      );
    case 'checkbox':
      return <input {...common} type="checkbox" className="h-[18px] w-[18px] accent-[var(--primary)]" checked={value === true} onChange={(event) => onChange(event.target.checked)} />;
    case 'datetime':
      return <input {...common} type="datetime-local" className={className} value={text} onChange={(event) => onChange(event.target.value)} />;
    case 'number':
      return <input {...common} type="number" inputMode="numeric" min={field.min ?? 0} max={field.max} step="1" className={`${className} tabular`} value={text} onChange={(event) => onChange(event.target.value)} />;
    case 'password': // never offered for saving or autofill by the browser
      return <input {...common} type="password" dir="ltr" autoComplete="off" className={className} value={text} onChange={(event) => onChange(event.target.value)} />;
    case 'email':
    case 'url':
      return <input {...common} type={field.type} dir="ltr" className={className} value={text} onChange={(event) => onChange(event.target.value)} />;
    case 'text':
    case 'date':
      return <input {...common} type={field.type} className={className} value={text} onChange={(event) => onChange(event.target.value)} />;
  }
}

interface FieldRowProps {
  field: Field;
  inputId: string;
  errorId: string;
  error?: string;
  children: ReactNode;
}

export function FieldRow({ field, inputId, errorId, error, children }: FieldRowProps) {
  const { t } = useI18n();
  return (
    <div className={field.wide ? 'sm:col-span-2' : ''}>
      {field.type === 'checkbox' ? (
        <label htmlFor={inputId} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-fg md:min-h-8">
          {children}
          {field.label}
        </label>
      ) : (
        <>
          <div className="mb-1 flex items-center">
            <label htmlFor={inputId} className="block text-xs font-medium text-muted">
              {field.label}
              {field.required && <span className="text-danger-fg" aria-hidden="true"> *</span>}
              {field.required && <span className="sr-only"> ({t('form.requiredShort')})</span>}
            </label>
            {field.info && <InfoTip label={field.label}>{field.info}</InfoTip>}
          </div>
          {children}
        </>
      )}
      {error
        ? <p id={errorId} className="animate-rise mt-1 text-xs font-medium text-danger-fg">{error}</p>
        : field.help && <p id={errorId} className="mt-1 text-xs text-subtle">{field.help}</p>}
    </div>
  );
}

interface EntityFormProps<Name extends string> {
  fields: readonly Field<Name>[];
  initial?: Partial<Record<Name, StoredValue | undefined>>;
  onSubmit: (values: StoredValues<Name>) => Promise<unknown>;
  submitLabel?: string;
  submittingLabel?: string;
  /** Empty the form after a successful save (forms that add one row after another). */
  resetOnSuccess?: boolean;
  onCancel?: () => void;
  successMessage?: string;
  columns?: 1 | 2;
}

export function EntityForm<Name extends string>({
  fields, initial = {}, onSubmit, submitLabel, submittingLabel, resetOnSuccess = false, onCancel, successMessage, columns = 2,
}: EntityFormProps<Name>) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [state, setState] = useState(() => initialFormState(fields, initial));
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Name, string>>>({});
  // The result is wrapped so that a save returning nothing is still told apart from a failed one.
  const { run, busy, error } = useAction(async (values: StoredValues<Name>) => {
    await onSubmit(values);
    return true;
  });
  const inputId = (name: Name) => `${formId}-${name}`;

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const missing = fields.filter((field) => field.required && field.type !== 'checkbox' && state[field.name] === '');
    const firstMissing = missing[0];
    if (firstMissing) {
      setFieldErrors(Object.fromEntries(missing.map((field) => [field.name, t('form.required')])) as Partial<Record<Name, string>>);
      document.getElementById(inputId(firstMissing.name))?.focus();
      return;
    }
    setFieldErrors({});
    const saved = await run(formToApi(fields, state));
    if (!saved) return;
    toast({ title: successMessage ?? t('toast.saved') });
    if (resetOnSuccess) setState(initialFormState(fields, initial));
  }

  // An error that names a field is shown under that field instead of only at the top.
  const namedField = error ? fields.find((field) => error.startsWith(`${field.name} `)) : undefined;
  const errors: Partial<Record<Name, string>> = namedField && error ? { ...fieldErrors, [namedField.name]: error } : fieldErrors;

  const renderField = (field: Field<Name>) => {
    const hintId = `${inputId(field.name)}-hint`;
    const fieldError = errors[field.name];
    return (
      <FieldRow key={field.name} field={field} inputId={inputId(field.name)} errorId={hintId} error={fieldError}>
        <FieldInput
          field={field}
          inputId={inputId(field.name)}
          errorId={fieldError || field.help ? hintId : undefined}
          invalid={Boolean(fieldError)}
          value={state[field.name]}
          onChange={(value) => {
            setState((previous) => ({ ...previous, [field.name]: value }));
            if (fieldErrors[field.name]) setFieldErrors((previous) => ({ ...previous, [field.name]: undefined }));
          }}
        />
      </FieldRow>
    );
  };
  const gridClass = `grid grid-cols-1 gap-x-4 gap-y-3 ${columns === 2 ? 'sm:grid-cols-2' : ''}`;
  // Progressive disclosure: fields marked `advanced` sit behind "More details" (open when one has a value or an error).
  const essential = fields.filter((field) => !field.advanced);
  const advanced = fields.filter((field) => field.advanced);
  const advancedOpen = advanced.some((field) => (state[field.name] !== '' && state[field.name] !== false) || errors[field.name]);

  return (
    <form onSubmit={(event) => { void handleSubmit(event); }} noValidate>
      <ErrorBox message={namedField ? null : error} />
      <div className={gridClass}>{essential.map(renderField)}</div>
      {advanced.length > 0 && (
        <details open={advancedOpen} className="group mt-4 rounded-tile border border-line">
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-muted hover:text-fg">
            <ChevronDown aria-hidden="true" size={16} className="transition-transform transition-ui group-open:rotate-180" />
            {t('form.moreDetails')}
          </summary>
          <div className={`${gridClass} border-t border-line p-3`}>{advanced.map(renderField)}</div>
        </details>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="submit" loading={busy} loadingLabel={submittingLabel ?? t('common.saving')}>{submitLabel ?? t('common.save')}</Button>
        {onCancel && <Button variant="secondary" offlineOk onClick={onCancel}>{t('common.cancel')}</Button>}
      </div>
    </form>
  );
}
