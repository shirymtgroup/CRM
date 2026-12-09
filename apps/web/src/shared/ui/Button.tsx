// Buttons: variants, sizes, loading, explained-disabled (focusable + tooltip) and offline awareness.

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Tooltip } from './Tooltip.tsx';
import { useOnline } from './online.tsx';

const VARIANTS = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover shadow-e1',
  secondary: 'bg-surface text-fg border border-line-strong hover:bg-hover',
  ghost: 'text-muted hover:bg-hover hover:text-fg',
  success: 'bg-success text-white hover:brightness-110 shadow-e1',
  danger: 'bg-danger text-white hover:brightness-110 shadow-e1',
} as const;
export type ButtonVariant = keyof typeof VARIANTS;

// Variants that commit something to the database; they are blocked while offline.
const NETWORK_VARIANTS: readonly ButtonVariant[] = ['primary', 'success', 'danger'];
const SIZES = {
  sm: 'min-h-9 sm:min-h-8 px-2.5 text-[13px] gap-1.5',
  md: 'min-h-11 sm:min-h-10 px-4 text-sm gap-2',
} as const;
export type ButtonSize = keyof typeof SIZES;

const BASE = 'inline-flex select-none items-center justify-center rounded-[6px] font-medium transition-[background-color,color,box-shadow,transform,filter] transition-ui active:scale-[.98]';
const BLOCKED = 'opacity-45 cursor-not-allowed active:scale-100';

interface ButtonClassOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

export function buttonClasses({ variant = 'secondary', size = 'md', className = '' }: ButtonClassOptions = {}): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** Shows a spinner and `loadingLabel`, and blocks clicks. */
  loading?: boolean;
  loadingLabel?: string;
  /** Keeps a disabled button focusable and explains why it is unavailable. */
  disabledReason?: string;
  /** Allow this button while offline (it changes nothing in the database). */
  offlineOk?: boolean;
}

export function Button({
  variant = 'primary', size = 'md', icon: Icon, loading = false, loadingLabel, disabled = false, disabledReason,
  offlineOk = false, className = '', type = 'button', onClick, children, ...rest
}: ButtonProps) {
  const { t } = useI18n();
  const online = useOnline();
  const offlineBlocked = !online && !offlineOk && NETWORK_VARIANTS.includes(variant);
  const reason = offlineBlocked ? t('app.offlineAction') : (disabled ? disabledReason : undefined);
  const blocked = disabled || loading || offlineBlocked;

  return (
    <Tooltip label={reason}>
      {(tooltipId) => (
        <button
          type={type}
          // With a reason the button stays focusable (aria-disabled) so keyboard users can read why.
          disabled={blocked && !reason}
          aria-disabled={blocked ? 'true' : undefined}
          aria-describedby={tooltipId}
          aria-busy={loading ? 'true' : undefined}
          onClick={(event) => {
            if (blocked) {
              event.preventDefault();
              return;
            }
            onClick?.(event);
          }}
          className={`${buttonClasses({ variant, size, className })} ${blocked ? BLOCKED : ''}`}
          {...rest}
        >
          {loading ? <LoaderCircle aria-hidden="true" size={16} className="animate-spin-ui" /> : Icon && <Icon aria-hidden="true" size={16} />}
          <span className="inline-flex items-center gap-2">{loading && loadingLabel ? loadingLabel : children}</span>
        </button>
      )}
    </Tooltip>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  icon: LucideIcon;
  /** The accessible name, also shown as a tooltip. */
  label: string;
  variant?: ButtonVariant;
}

export function IconButton({ icon: Icon, label, variant = 'ghost', className = '', ...rest }: IconButtonProps) {
  return (
    <Tooltip label={label}>
      {(tooltipId) => (
        <button type="button" aria-label={label} aria-describedby={tooltipId} className={`${buttonClasses({ variant, size: 'md', className })} !px-0 w-11 sm:w-10`} {...rest}>
          <Icon aria-hidden="true" size={18} />
        </button>
      )}
    </Tooltip>
  );
}

interface ButtonLinkProps {
  to: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}

export function ButtonLink({ to, variant = 'secondary', size = 'md', icon: Icon, className = '', children }: ButtonLinkProps) {
  return (
    <Link to={to} className={buttonClasses({ variant, size, className })}>
      {Icon && <Icon aria-hidden="true" size={16} />}
      <span>{children}</span>
    </Link>
  );
}
