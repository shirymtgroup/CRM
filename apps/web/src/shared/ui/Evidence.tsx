// Evidence: a quoted sentence, the source it came from, and fact rows with their evidence check.

import type { ReactNode } from 'react';
import { ExternalLink as ExternalIcon } from 'lucide-react';

/** The host of an address without "www."; an address that cannot be read is returned as given. */
export function sourceHost(href: string): string {
  try {
    return new URL(href).host.replace(/^www\./, '') || href;
  } catch {
    return href;
  }
}

interface SourceLinkProps {
  href: string;
  /** Shown instead of the host. */
  children?: ReactNode;
  className?: string;
}

/** The source of a fact: its host, left to right, opening in a new tab. */
export function SourceLink({ href, children, className = '' }: SourceLinkProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" dir="ltr" className={`inline-flex max-w-full items-center gap-1.5 text-xs text-link hover:underline ${className}`}>
      <ExternalIcon aria-hidden="true" size={12} className="shrink-0" />
      <span className="truncate">{children ?? sourceHost(href)}</span>
    </a>
  );
}

interface QuoteProps {
  children: ReactNode;
  /** Under the quote: usually a SourceLink. */
  source?: ReactNode;
  className?: string;
}

export function Quote({ children, source, className = '' }: QuoteProps) {
  return (
    <figure className={`border-s-[3px] border-brand-sky px-3.5 py-1 ${className}`}>
      <blockquote dir="auto" className="align-parent text-md text-fg">{children}</blockquote>
      {source && <figcaption className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-subtle">{source}</figcaption>}
    </figure>
  );
}

interface EvidenceListProps {
  children: ReactNode;
  className?: string;
}

export function EvidenceList({ children, className = '' }: EvidenceListProps) {
  return <dl className={className}>{children}</dl>;
}

interface EvidenceFactProps {
  label: string;
  value: ReactNode;
  /** Address of the source. */
  source?: string;
  /** The evidence-check badge. */
  check?: ReactNode;
}

export function EvidenceFact({ label, value, source, check }: EvidenceFactProps) {
  const missing = value === null || value === undefined || value === '';
  return (
    <div className="grid grid-cols-1 items-baseline gap-x-3 gap-y-0.5 border-b border-line py-[9px] text-sm last:border-b-0 md:grid-cols-[130px_minmax(0,1fr)]">
      <dt className="text-subtle">{label}</dt>
      <dd className="min-w-0 font-medium text-fg [overflow-wrap:anywhere]">
        {missing ? '—' : typeof value === 'string' ? <bdi>{value}</bdi> : value}
        {(source || check) && (
          <span className="mt-1 flex flex-wrap items-center gap-2 font-normal">
            {source && <SourceLink href={source} />}
            {check}
          </span>
        )}
      </dd>
    </div>
  );
}
