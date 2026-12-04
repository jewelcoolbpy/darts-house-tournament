import { cx } from '@/lib/cx';

export function Score({ a, b, size = 'md' }: { a: number | null; b: number | null; size?: 'md' | 'lg' | 'xl' }) {
  if (a === null || b === null) return <span className="text-[13px] text-muted">—</span>;
  const cls = size === 'xl' ? 'text-[48px]' : size === 'lg' ? 'text-[24px]' : 'text-[17px]';
  return (
    <span className={cx('tnum font-semibold text-fg', cls)}>
      {a}
      <span className="mx-1.5 font-normal text-muted">-</span>
      {b}
    </span>
  );
}
