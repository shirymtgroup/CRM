// Design-system primitives. Feature code imports from here and never hard-codes colours or sizes.
export { Button, ButtonLink, IconButton, buttonClasses, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button.tsx';
export { Card, DefinitionList, PageHeader, type DefinitionItem } from './Card.tsx';
export { Badge, CountBadge, STATUS_TONES, StatusBadge, statusTone, type StatusDomain, type Tone } from './Badge.tsx';
export { EmptyState, ErrorBox, Notice, Skeleton, SkeletonRows } from './Feedback.tsx';
export { Loaded } from './Loaded.tsx';
export { Table, type Column } from './Table.tsx';
export { Tabs, type Tab } from './Tabs.tsx';
export { Dialog, type DialogProps } from './Dialog.tsx';
export { ConfirmProvider, useConfirm, usePrompt, type ConfirmOptions, type PromptOptions } from './Confirm.tsx';
export { ToastProvider, useToast, type ShowToast, type ToastOptions, type ToastTone } from './Toast.tsx';
export { Tooltip } from './Tooltip.tsx';
export { Stepper, type Step } from './Stepper.tsx';
export { KpiTile, ProgressBar } from './Kpi.tsx';
export { InfoTip } from './InfoTip.tsx';
export { ExternalLink } from './ExternalLink.tsx';
export { THEME_PREFERENCES, ThemeProvider, useTheme, type ResolvedTheme, type Theme, type ThemePreference } from './theme.tsx';
export { OnlineProvider, useOnline } from './online.tsx';
export { useCountUp, useHotkeys, useMediaQuery, usePageTitle, useReducedMotion, type HotkeyBindings } from './hooks.ts';
export {
  EntityForm, FieldInput, FieldRow, INPUT_CLASS, formToApi, initialFormState, isoToLocalInput,
  type Field, type FieldOption, type FieldType, type FormState, type FormValue, type StoredValue, type StoredValues,
} from './EntityForm.tsx';
