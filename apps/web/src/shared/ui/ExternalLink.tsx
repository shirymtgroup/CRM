import type { ReactNode } from 'react';
import { ExternalLink as ExternalIcon } from 'lucide-react';

/** Link that leaves the app; always opens in a new tab. A bare address is rendered left to right. */
export function ExternalLink({ href, children }: { href: string; children?: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-link underline decoration-from-font underline-offset-2 [overflow-wrap:anywhere]">
      <bdi dir={children ? undefined : 'ltr'}>{children ?? href}</bdi>
      <ExternalIcon aria-hidden="true" size={13} className="shrink-0" />
    </a>
  );
}
