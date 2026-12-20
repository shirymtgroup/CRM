// The page frame's contract with the screens.
//
// The shell owns one header bar at the top of the content sheet. A screen fills it with <PageHeader>: the title goes
// into the bar's title slot and the actions into its actions slot (a second row on a phone), through portals, so the
// bar stays put while the screen's body scrolls. Without a shell around it (Storybook, a component test) the header
// renders in place.
//
// The body is centred and padded by default. A screen that needs the whole sheet (a table, a split view, a record
// with a rail) wraps its content in <PageBody layout="flush">.

import { createContext, useContext, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { usePageTitle } from './hooks.ts';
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
  /** Kept for older screens: shown as a quiet label before the title. Prefer `breadcrumb`. */
  eyebrow?: ReactNode;
}

function Separator() {
  const { dir } = useI18n();
  const Icon = dir === 'rtl' ? ChevronLeft : ChevronRight;
  return <Icon aria-hidden="true" size={14} className="shrink-0 text-subtle" />;
}

function Title({ title, breadcrumb = [], subtitle, eyebrow }: PageHeaderProps) {
  const { dir } = useI18n();
  const back = breadcrumb.at(-1);
  const BackIcon = dir === 'rtl' ? ChevronRight : ChevronLeft;
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-sm text-subtle">
      {back && (
        <Link to={back.to} aria-label={back.label} className="-ms-2 flex h-10 w-9 shrink-0 items-center justify-center rounded-control text-muted md:hidden">
          <BackIcon aria-hidden="true" size={20} />
        </Link>
      )}
      {breadcrumb.map((crumb) => (
        <span key={crumb.to} className="flex shrink-0 items-center gap-1.5 max-md:hidden">
          <Link to={crumb.to} className="rounded-xs transition-colors transition-ui hover:text-fg">{crumb.label}</Link>
          <Separator />
        </span>
      ))}
      {eyebrow && <span className="shrink-0 max-md:hidden">{eyebrow}</span>}
      <h1 className="truncate text-lg font-semibold text-fg md:text-md">{typeof title === 'string' ? <bdi>{title}</bdi> : title}</h1>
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
  children: ReactNode;
  className?: string;
}

/** A titled block of a page body: 13px/600 title, no box of its own. */
export function Section({ title, badge, actions, children, className = '' }: SectionProps) {
  return (
    <section className={className}>
      <div className="mb-2.5 flex min-h-7 items-center gap-2">
        <h2 className="text-sm font-semibold text-fg">{title}</h2>
        {badge}
        {actions && <div className="ms-auto flex items-center gap-1.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
