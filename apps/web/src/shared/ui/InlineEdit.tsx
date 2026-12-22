// A value that turns into a field on click or Enter. Saves on Enter or on leaving the field (Ctrl/⌘+Enter in a
// text area), cancels on Escape. A refused save puts the old value back and reports the reason.
// The type "title" is one line of text that may be long: the field wraps and grows, and Enter saves.

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

export type InlineEditType = 'text' | 'number' | 'date' | 'email' | 'url' | 'select' | 'textarea' | 'title';

export interface InlineEditOption {
  value: string;
  label: string;
}

interface InlineEditProps {
  value: string | null;
  /** Empty text is saved as null. A rejected promise means the save was refused. */
  onSave: (next: string | null) => Promise<unknown>;
  /** Accessible name: what is being edited. */
  label: string;
  type?: InlineEditType;
  /** For type "select". */
  options?: readonly InlineEditOption[];
  /** For type "select": there is no empty choice. */
  required?: boolean;
  /** Shown while there is no value, e.g. "Add". */
  placeholder: string;
  readOnly?: boolean;
  /** How the value is shown while not editing. Default: the text itself (the option's label for a select). */
  display?: (value: string) => ReactNode;
  onError?: (message: string) => void;
  /** Starts as a field, for a value that has its own edit button. */
  startEditing?: boolean;
  /** The field closed: saved, refused or cancelled. */
  onClose?: () => void;
  className?: string;
}

const LTR_TYPES: readonly InlineEditType[] = ['email', 'url'];
const BOX = 'min-h-[30px] w-full min-w-0 rounded-control px-1.5 py-[5px] text-start text-sm';
const FIELD = `${BOX} border border-line-strong bg-surface font-medium text-fg`;

export function InlineEdit({
  value, onSave, label, type = 'text', options = [], required = false, placeholder, readOnly = false, display, onError, startEditing = false, onClose, className = '',
}: InlineEditProps) {
  const id = useId();
  const [editing, setEditing] = useState(startEditing);
  const [draft, setDraft] = useState(startEditing ? (value ?? '') : '');
  const [saving, setSaving] = useState(false);
  const ltr = LTR_TYPES.includes(type);

  function shown(): ReactNode {
    if (value === null || value === '') return <span className="font-normal text-subtle">{readOnly ? '—' : placeholder}</span>;
    if (display) return display(value);
    const text = type === 'select' ? (options.find((option) => option.value === value)?.label ?? value) : value;
    return <bdi dir={ltr ? 'ltr' : undefined}>{text}</bdi>;
  }

  // `data-field`: a PropertyList leaves the padding of its value to the field.
  if (readOnly) return <span data-field className={`${BOX} block font-medium text-fg [overflow-wrap:anywhere] ${className}`}>{shown()}</span>;

  function start() {
    setDraft(value ?? '');
    setEditing(true);
  }

  async function commit(text: string) {
    setEditing(false);
    const next = text.trim() === '' ? null : text.trim();
    if (next === (value ?? null)) {
      onClose?.();
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
      onClose?.();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setEditing(false);
      onClose?.();
    }
    if (event.key === 'Enter' && (type !== 'textarea' || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void commit(draft);
    }
  }

  if (editing) {
    const common = {
      'data-field': true,
      'aria-label': label,
      autoFocus: true,
      value: draft,
      onKeyDown,
      onBlur: () => { void commit(draft); },
      className: `${FIELD} ${className}`,
    };
    if (type === 'select') {
      return (
        <select {...common} onChange={(event) => setDraft(event.target.value)}>
          {!required && <option value="">—</option>}
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      );
    }
    if (type === 'textarea') {
      return <textarea {...common} dir="auto" rows={3} onChange={(event) => setDraft(event.target.value)} />;
    }
    if (type === 'title') {
      // A title is one line, unless it was stored with several: then its lines stay.
      return (
        <textarea {...common} dir="auto" rows={1} className={`${common.className} resize-none [field-sizing:content]`}
          onChange={(event) => setDraft(value?.includes('\n') ? event.target.value : event.target.value.replace(/\s*\n\s*/g, ' '))} />
      );
    }
    return <input {...common} type={type} dir={ltr ? 'ltr' : undefined} onChange={(event) => setDraft(event.target.value)} />;
  }

  // The name is the label and then the value shown, so a person who says what they see ("Arava Agritech") finds it.
  return (
    <button
      type="button"
      data-field
      aria-labelledby={`${id}-label ${id}-value`}
      aria-busy={saving ? 'true' : undefined}
      disabled={saving}
      onClick={start}
      className={`${BOX} flex cursor-text items-center gap-1.5 font-medium text-fg transition-colors transition-ui [overflow-wrap:anywhere] hover:bg-hover hover:ring-1 hover:ring-inset hover:ring-line-strong ${className}`}
    >
      <span id={`${id}-label`} className="sr-only">{label}</span>
      <span id={`${id}-value`} className="min-w-0 flex-1">{shown()}</span>
      {saving && <LoaderCircle aria-hidden="true" size={14} className="animate-spin-ui shrink-0 text-subtle" />}
    </button>
  );
}
