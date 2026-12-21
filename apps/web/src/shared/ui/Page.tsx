// The page frame's contract with the screens.
//
// The shell owns one header bar at the top of the content sheet. A screen fills it with <PageHeader>: the title goes
// into the bar's title slot and the actions into its actions slot (a second row on a phone), through portals, so the
// bar stays put while the screen's body scrolls. Without a shell around it (Storybook, a component test) the header
// renders in place.
//
// The body is centred and padded by default. A screen that needs the whole sheet (a table, a split view, a record
// with a rail) wraps its content in <PageBody layout="flush">.

import { createContext, useContext, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { IconButton } from './Button.tsx';
import { usePageTitle } from './hooks.ts';
import { InlineEdit } from './InlineEdit.tsx';
import { ResizeHandle, paneWidthStyle, usePaneWidth } from './Resizer.tsx';

export interface PageSlots {
  title: HTMLElement | null;
  actions: HTMLElement | null;
}

const PageSlotsContext = createContext<PageSlots | null>(null);

/** Mounted by the shell around the screens, with the two elements of its header bar. */
export function PageSlotsProvider({ slots, children }: { slots: PageSlots; children: ReactNode }) {
  return <PageSlotsContext.Provider value={slots}>{children}</PageSlotsContext.Provider>;
}

export interface Crumb {
  label: string;
  to: string;
}

export interface PageHeaderProps {
  title: ReactNode;
  /** The document title when `title` is not plain text. */
  documentTitle?: string;
  /** The way back to the list this record belongs to: "Companies › Negev Foods". On a phone the last one is the back arrow. */
  breadcrumb?: readonly Crumb[];
  /** One quiet line after the title (wide screens only). */
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** The page shows its own title (<RecordTitle>), so the bar has only the way back. */
  record?: boolean;
  /** Kept for older screens: shown as a quiet label before the title. Prefer `breadcrumb`. */
  eyebrow?: ReactNode;
}

function Separator() {
  const { dir } = useI18n();
  const Icon = dir === 'rtl' ? ChevronLeft : ChevronRight;
  return <Icon aria-hidden="true" size={14} className="shrink-0 text-subtle" />;
}

function Title({ title, breadcrumb = [], subtitle, eyebrow, record = false }: PageHeaderProps) {
  const { dir } = useI18n();
  const back = breadcrumb.at(-1);
  const BackIcon = dir === 'rtl' ? ChevronRight : ChevronLeft;
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-sm text-subtle">
      {back && (
        <Link to={back.to} aria-label={back.label} className={`-ms-2 flex h-10 min-w-9 items-center rounded-control text-muted md:hidden ${record ? 'gap-1 pe-2 text-md font-medium' : 'shrink-0 justify-center'}`}>
          <BackIcon aria-hidden="true" size={20} className="shrink-0" />
          {record && <span className="truncate">{back.label}</span>}
        </Link>
      )}
      {breadcrumb.map((crumb, index) => (
        <span key={crumb.to} className="flex shrink-0 items-center gap-1.5 max-md:hidden">
          <Link to={crumb.to} className={`rounded-xs transition-colors transition-ui hover:text-fg ${record ? 'font-medium' : ''}`}>{crumb.label}</Link>
          {(!record || index < breadcrumb.length - 1) && <Separator />}
        </span>
      ))}
      {eyebrow && <span className="shrink-0 max-md:hidden">{eyebrow}</span>}
      {!record && <h1 className="truncate text-lg font-semibold text-fg md:text-md">{typeof title === 'string' ? <bdi>{title}</bdi> : title}</h1>}
      {subtitle && <span className="ms-2 truncate max-wide:hidden">{subtitle}</span>}
    </div>
  );
}

/** The screen's title and actions, shown in the header bar of the content sheet. Also sets the document title. */
export function PageHeader(props: PageHeaderProps) {
  const { title, documentTitle, actions } = props;
  const slots = useContext(PageSlotsContext);
  usePageTitle(documentTitle ?? (typeof title === 'string' ? title : undefined));

  if (!slots) {
    return (
      <div className="mb-4 flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-2">
        <Title {...props} />
        {actions && <div className="no-print ms-auto flex items-center gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <>
      {slots.title && createPortal(<Title {...props} />, slots.title)}
      {slots.actions && actions && createPortal(actions, slots.actions)}
    </>
  );
}

const LAYOUTS = {
  /** A centred column, at most 1180px wide: Today, Reports, Settings. */
  page: '',
  /** Padded, as wide as the sheet. */
  wide: '',
  /** No padding: the content touches the sheet's edges and takes its height (tables, split views, records). */
  flush: 'md:h-full',
} as const;
export type PageLayout = keyof typeof LAYOUTS;

interface PageBodyProps {
  layout?: PageLayout;
  children: ReactNode;
  className?: string;
}

/**
 * Declares how the screen uses the content sheet. The shell reads `data-page` from here (see AppShell); a screen
 * without a PageBody gets the default `page` layout.
 */
export function PageBody({ layout = 'page', children, className = '' }: PageBodyProps) {
  return <div data-page={layout} className={`${LAYOUTS[layout]} ${className}`}>{children}</div>;
}

interface RecordTitleProps {
  /** The tile or picture before the title. */
  mark: ReactNode;
  title: string;
  /** Makes the title editable in place. A rejected `onSave` means it was refused. */
  edit?: { label: string; onSave: (next: string | null) => Promise<unknown>; onError: (message: string) => void };
  /** The quiet line under the title: what the record belongs to, its state. */
  children?: ReactNode;
}

/** The title block of a record page, and its only title: use it with `<PageHeader record>`. */
export function RecordTitle({ mark, title, edit, children }: RecordTitleProps) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex items-start gap-3.5">
      {mark}
      <div className="min-w-0 flex-1">
        {editing && edit
          ? <InlineEdit type="title" className="!text-xl !font-bold" startEditing placeholder="" value={title} label={edit.label} onSave={edit.onSave} onError={edit.onError} onClose={() => setEditing(false)} />
          : (
            <div className="group/title flex items-start gap-1.5">
              <h1 dir="auto" className="tight min-w-0 text-2xl font-bold [overflow-wrap:anywhere]"><bdi>{title}</bdi></h1>
              {edit && (
                <IconButton icon={Pencil} size="sm" label={edit.label} onClick={() => setEditing(true)}
                  className="shrink-0 transition-opacity md:opacity-0 md:focus-visible:opacity-100 md:group-hover/title:opacity-100" />
              )}
            </div>
          )}
        {children && <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">{children}</div>}
      </div>
    </div>
  );
}

interface RecordLayoutProps {
  /** Title block, tracker, next step, tabs, content. */
  children: ReactNode;
  /** People and properties. Sits at the end edge; under the main column below 960px. */
  rail: ReactNode;
  railLabel: string;
}

/**
 * The two columns of a record page (lead card, company, deal, search template). Use inside `<PageBody layout="flush">`.
 * Beside the main column, the rail's start edge can be dragged; the width is shared by every record page.
 */
export function RecordLayout({ children, rail, railLabel }: RecordLayoutProps) {
  const pane = usePaneWidth({ key: 'record-rail', min: 260, max: 640 });
  const railRef = useRef<HTMLElement>(null);
  return (
    <div style={paneWidthStyle('--rail-user-w', pane.width)} className="grid min-h-full grid-cols-1 rail:grid-cols-[minmax(0,1fr)_min(var(--rail-user-w,var(--rail-w)),50%)]">
      <div className="flex min-w-0 flex-col gap-5 px-3 pb-6 pt-4 md:px-6 md:pb-10 md:pt-5">{children}</div>
      <aside ref={railRef} aria-label={railLabel} className="relative flex min-w-0 flex-col gap-5 border-t border-line bg-sunken px-3 py-4 md:p-5 rail:border-s rail:border-t-0">
        {rail}
        <ResizeHandle pane={pane} paneRef={railRef} edge="start" className="max-rail:hidden" />
      </aside>
    </div>
  );
}

interface SectionProps {
  title: ReactNode;
  /** A count or badge right after the title. */
  badge?: ReactNode;
  actions?: ReactNode;
  /** Makes the block a named region that a screen reader can jump to. Only for the few main blocks of a screen. */
  landmark?: boolean;
  children: ReactNode;
  className?: string;
}

/** A titled block of a page body: 13px/600 title, no box of its own. */
export function Section({ title, badge, actions, landmark = false, children, className = '' }: SectionProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={landmark ? titleId : undefined} className={className}>
      <div className="mb-2.5 flex min-h-7 items-center gap-2">
        <h2 id={titleId} className="text-sm font-semibold text-fg">{title}</h2>
        {badge}
        {actions && <div className="ms-auto flex items-center gap-1.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
