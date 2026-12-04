import { cx } from '@/lib/cx';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size = 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover',
  secondary: 'bg-control text-fg hover:bg-[var(--bg-control-hover)] border border-line',
  danger: 'text-danger-text border border-line hover:bg-[var(--danger-bg)]',
  ghost: 'text-muted hover:text-fg hover:bg-control',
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
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] font-medium',
        'transition-[background-color,color] duration-[120ms] select-none',
        'disabled:opacity-50 disabled:pointer-events-none',
        size === 'lg' ? 'min-h-[52px] px-5 text-[17px]' : 'min-h-[44px] px-4 text-[15px]',
        VARIANT[variant],
        className,
      )}
      {...props}
    />
  );
}
