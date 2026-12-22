// Design-system primitives. Feature code imports from here and never hard-codes colours or sizes.
export { Button, ButtonLink, IconButton, buttonClasses, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button.tsx';
export { Card, DefinitionList, type DefinitionItem } from './Card.tsx';
export { PageBody, PageHeader, PageSlotsProvider, RecordLayout, RecordTitle, Section, type Crumb, type PageHeaderProps, type PageLayout, type PageSlots } from './Page.tsx';
export { Kbd } from './Kbd.tsx';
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
export { BarList, type BarItem } from './BarList.tsx';
export { ColumnChart, type ChartColumn } from './ColumnChart.tsx';
export { KpiTile, ProgressBar, StatTile } from './Kpi.tsx';
export { InfoTip } from './InfoTip.tsx';
export { ExternalLink } from './ExternalLink.tsx';
export { THEME_PREFERENCES, ThemeProvider, useTheme, type ResolvedTheme, type Theme, type ThemePreference } from './theme.tsx';
export { OnlineProvider, useOnline } from './online.tsx';
export { useCountUp, useHotkeys, useMediaQuery, usePageTitle, useReducedMotion, type HotkeyBindings } from './hooks.ts';
export {
  EntityForm, FieldInput, FieldRow, INPUT_CLASS, formToApi, initialFormState, isoToLocalInput,
  type Field, type FieldOption, type FieldType, type FormState, type FormValue, type StoredValue, type StoredValues,
} from './EntityForm.tsx';

// Records: tracker, next step, timeline, inline editing, scores, evidence.
export { StepTracker, type StepState, type TrackerStep } from './StepTracker.tsx';
export { NextStep, type NextStepTone } from './NextStep.tsx';
export { Timeline, TimelineItem, activityIcon, type TimelineKind } from './Timeline.tsx';
export { Composer, type ComposerMode } from './Composer.tsx';
export { InlineEdit, type InlineEditOption, type InlineEditType } from './InlineEdit.tsx';
export { PropertyList, type PropertyItem } from './PropertyList.tsx';
export { Avatar, initials } from './Avatar.tsx';
export { ScoreParts, ScoreRing, TierBadge, type ScorePart, type ScoreTier } from './Score.tsx';
export { EvidenceFact, EvidenceList, Quote, SourceLink, sourceHost } from './Evidence.tsx';
export { AgentMark } from './AgentMark.tsx';
export { Checkbox, FIELD_CLASS, FieldLabel, Select, TextInput, Textarea } from './Fields.tsx';
export { CheckList, type CheckItem } from './CheckList.tsx';

// Lists and queues: table, filters, split view, panel, board.
export { DataTable, PHONE_QUERY, type DataColumn, type DataSort } from './DataTable.tsx';
export { FilterBar, FilterChip, SearchField, type FilterOption } from './Filters.tsx';
export { Menu, type MenuItem, type MenuTriggerProps } from './Menu.tsx';
export { SegmentedControl, type SegmentOption } from './SegmentedControl.tsx';
export { DecisionBar, QueueItem, QueueList, SplitView } from './SplitView.tsx';
export { SidePanel } from './SidePanel.tsx';
export { ResizeHandle, paneWidthStyle, usePaneWidth, type PaneWidth, type PaneWidthOptions } from './Resizer.tsx';
export { Board, BoardCard, BoardColumn } from './Board.tsx';
