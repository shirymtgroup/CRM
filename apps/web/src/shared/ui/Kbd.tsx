// Keyboard hint. Keys are always written left to right, also inside Hebrew text.

const TONES = {
  default: 'border-line-strong bg-sunken text-subtle',
  /** On a filled button: translucent, in the button's own text colour. */
  onSolid: 'border-white/30 bg-white/15 text-current',
} as const;

interface KbdProps {
  /** One key ("A") or several separated by spaces ("Ctrl K", "G T"): each becomes its own key cap. */
  keys: string;
  tone?: keyof typeof TONES;
  className?: string;
}

export function Kbd({ keys, tone = 'default', className = '' }: KbdProps) {
  return (
    <span dir="ltr" className={`inline-flex shrink-0 items-center gap-0.5 ${className}`}>
      {keys.split(' ').map((key, index) => (
        <kbd key={`${key}-${index}`} className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-xs border px-1 font-sans text-2xs font-medium leading-none ${TONES[tone]}`}>
          {key}
        </kbd>
      ))}
    </span>
  );
}
