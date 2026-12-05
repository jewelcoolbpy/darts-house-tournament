import { cx } from '@/lib/cx';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size = 'md' | 'lg';

// 確定色 #09ADB4 は通常時のまま。ホバー/押下は影・リングで区別し、色は変えない（PART B 9）
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg font-bold shadow-[var(--shadow-primary)] hover:shadow-[var(--shadow-raised)] active:shadow-[var(--shadow-sm)]',
  secondary: 'bg-surface text-fg border border-line font-semibold shadow-[var(--shadow-sm)] hover:bg-control-hover',
  danger: 'bg-surface text-danger-text border border-line font-semibold hover:bg-[var(--danger-bg)]',
  ghost: 'text-muted font-medium hover:text-fg hover:bg-accent-surface',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-button)] whitespace-nowrap select-none',
        'transition-[box-shadow,background-color,color] duration-[120ms]',
        'disabled:opacity-50 disabled:pointer-events-none disabled:shadow-none',
        size === 'lg' ? 'min-h-[52px] px-5 text-[17px]' : 'min-h-[44px] px-4 text-[15px]',
        VARIANT[variant],
        className,
      )}
      {...props}
    />
  );
}
