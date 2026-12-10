// Buttons: variants, sizes, loading, explained-disabled (focusable + tooltip), offline awareness and a shortcut hint.
// Heights: 28 / 32 / 40 with a mouse, 36 / 40 / 40 on a phone (tap targets).

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Kbd } from './Kbd.tsx';
import { Tooltip } from './Tooltip.tsx';
import { useOnline } from './online.tsx';

const VARIANTS = {
  primary: 'border border-transparent bg-primary font-semibold text-on-primary shadow-e1 hover:bg-primary-hover',
  secondary: 'border border-line-strong bg-surface font-medium text-fg shadow-e1 hover:bg-hover',
  ghost: 'border border-transparent font-medium text-muted hover:bg-hover hover:text-fg',
  success: 'border border-transparent bg-success font-semibold text-white shadow-e1 hover:brightness-110',
  // Quiet by default: red text that fills on hover. The solid form is for the confirm step of a destructive action.
  danger: 'border border-line-strong bg-surface font-medium text-danger-fg shadow-e1 hover:border-danger-line hover:bg-danger-soft',
} as const;
const SOLID_DANGER = 'border border-transparent bg-danger font-semibold text-white shadow-e1 hover:brightness-110';
export type ButtonVariant = keyof typeof VARIANTS;

// Variants that commit something to the database; they are blocked while offline.
const NETWORK_VARIANTS: readonly ButtonVariant[] = ['primary', 'success', 'danger'];
const FILLED_VARIANTS: readonly ButtonVariant[] = ['primary', 'success'];
const SIZES = {
  sm: 'h-9 md:h-7 px-2 text-xs gap-1.5',
  md: 'h-10 md:h-8 px-3 text-sm gap-1.5',
  lg: 'h-10 px-4 text-base gap-2',
} as const;
const ICON_SIZES = { sm: 'h-9 w-9 md:h-7 md:w-7', md: 'h-10 w-10 md:h-8 md:w-8', lg: 'h-10 w-10' } as const;
export type ButtonSize = keyof typeof SIZES;

const BASE = 'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-control transition-[background-color,border-color,color,box-shadow,transform,filter] transition-ui active:scale-[.98]';
const BLOCKED = 'opacity-45 cursor-not-allowed active:scale-100';

interface ButtonClassOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** With `variant="danger"`: a filled red button. */
  solid?: boolean;
  className?: string;
}

export function buttonClasses({ variant = 'secondary', size = 'md', solid = false, className = '' }: ButtonClassOptions = {}): string {
  const look = solid && variant === 'danger' ? SOLID_DANGER : VARIANTS[variant];
  return `${BASE} ${look} ${SIZES[size]} ${className}`;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** With `variant="danger"`: a filled red button (the confirm step of a destructive action). */
  solid?: boolean;
  /** The button's keyboard shortcut, shown inside it ("A", "Ctrl Enter"). The owner of the screen binds the key. */
  kbd?: string;
  /** Shows a spinner and `loadingLabel`, and blocks clicks. */
  loading?: boolean;
  loadingLabel?: string;
  /** Keeps a disabled button focusable and explains why it is unavailable. */
  disabledReason?: string;
  /** Allow this button while offline (it changes nothing in the database). */
  offlineOk?: boolean;
}

export function Button({
  variant = 'primary', size = 'md', icon: Icon, solid = false, kbd, loading = false, loadingLabel, disabled = false, disabledReason,
  offlineOk = false, className = '', type = 'button', onClick, children, ...rest
}: ButtonProps) {
  const { t } = useI18n();
  const online = useOnline();
  const offlineBlocked = !online && !offlineOk && NETWORK_VARIANTS.includes(variant);
  const reason = offlineBlocked ? t('app.offlineAction') : (disabled ? disabledReason : undefined);
  const blocked = disabled || loading || offlineBlocked;
  const filled = FILLED_VARIANTS.includes(variant) || (solid && variant === 'danger');
  const iconSize = size === 'sm' ? 14 : 16;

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
          aria-keyshortcuts={kbd ? kbd.replaceAll(' ', '+') : undefined}
          onClick={(event) => {
            if (blocked) {
              event.preventDefault();
              return;
            }
            onClick?.(event);
          }}
          className={`${buttonClasses({ variant, size, solid, className })} ${blocked ? BLOCKED : ''}`}
          {...rest}
        >
          {loading ? <LoaderCircle aria-hidden="true" size={iconSize} className="animate-spin-ui" /> : Icon && <Icon aria-hidden="true" size={iconSize} />}
          <span className="inline-flex items-center gap-1.5">{loading && loadingLabel ? loadingLabel : children}</span>
          {kbd && <Kbd keys={kbd} tone={filled ? 'onSolid' : 'default'} className="max-md:hidden" />}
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
  size?: ButtonSize;
}

export function IconButton({ icon: Icon, label, variant = 'ghost', size = 'md', className = '', ...rest }: IconButtonProps) {
  return (
    <Tooltip label={label}>
      {(tooltipId) => (
        <button type="button" aria-label={label} aria-describedby={tooltipId} className={`${BASE} ${VARIANTS[variant]} ${ICON_SIZES[size]} ${className}`} {...rest}>
          <Icon aria-hidden="true" size={size === 'sm' ? 14 : 16} />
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
      {Icon && <Icon aria-hidden="true" size={size === 'sm' ? 14 : 16} />}
      <span>{children}</span>
    </Link>
  );
}
