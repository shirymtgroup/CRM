// Standalone form fields with one look: 32px high (40 on a phone), 13px text, 6px radius.
// The caller links a field to its label, hint and error with ids (see FieldLabel).

import type { ComponentPropsWithRef, ReactNode } from 'react';

export const FIELD_CLASS = 'w-full min-w-0 rounded-control border bg-surface px-2.5 text-sm text-fg placeholder:text-subtle transition-colors transition-ui disabled:cursor-not-allowed disabled:opacity-50';
const VALID = 'border-line-strong hover:border-subtle';
const INVALID = 'border-danger-fg';
const HEIGHT = 'h-10 md:h-8';

function fieldClass(invalid: boolean, extra: string, className: string): string {
  return `${FIELD_CLASS} ${invalid ? INVALID : VALID} ${extra} ${className}`;
}

interface InvalidProp {
  invalid?: boolean;
}

export function TextInput({ invalid = false, className = '', type = 'text', ...rest }: ComponentPropsWithRef<'input'> & InvalidProp) {
  return <input type={type} aria-invalid={invalid ? true : undefined} className={fieldClass(invalid, HEIGHT, className)} {...rest} />;
}

export function Select({ invalid = false, className = '', children, ...rest }: ComponentPropsWithRef<'select'> & InvalidProp) {
  return <select aria-invalid={invalid ? true : undefined} className={fieldClass(invalid, HEIGHT, className)} {...rest}>{children}</select>;
}

export function Textarea({ invalid = false, className = '', rows = 4, ...rest }: ComponentPropsWithRef<'textarea'> & InvalidProp) {
  return <textarea rows={rows} dir="auto" aria-invalid={invalid ? true : undefined} className={fieldClass(invalid, 'py-2 leading-5', className)} {...rest} />;
}

export function Checkbox({ invalid = false, className = '', ...rest }: Omit<ComponentPropsWithRef<'input'>, 'type'> & InvalidProp) {
  return <input type="checkbox" aria-invalid={invalid ? true : undefined} className={`h-[18px] w-[18px] shrink-0 rounded-[5px] accent-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`} {...rest} />;
}

interface FieldLabelProps {
  label: string;
  /** Id of the field inside. */
  htmlFor: string;
  required?: boolean;
  /** Shown after the label of a required field, for screen readers. */
  requiredLabel?: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Id given to the hint or error text: pass the same id to the field's aria-describedby. Default `${htmlFor}-hint`. */
  describedById?: string;
  children: ReactNode;
  className?: string;
}

/** A 12px label above a field, with its hint or error under it. */
export function FieldLabel({ label, htmlFor, required = false, requiredLabel, hint, error, describedById, children, className = '' }: FieldLabelProps) {
  const noteId = describedById ?? `${htmlFor}-hint`;
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted">
        {label}
        {required && <span aria-hidden="true" className="text-danger-fg"> *</span>}
        {required && requiredLabel && <span className="sr-only"> ({requiredLabel})</span>}
      </label>
      {children}
      {error
        ? <p id={noteId} className="text-xs font-medium text-danger-fg">{error}</p>
        : hint && <p id={noteId} className="text-xs text-subtle">{hint}</p>}
    </div>
  );
}
