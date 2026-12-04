export function Score({ a, b }: { a: number | null; b: number | null }) {
  if (a === null || b === null) return <span className="text-muted-foreground text-sm">—</span>;
  return (
    <span className="tnum text-xl font-extrabold">
      {a}
      <span className="text-muted-foreground mx-1 font-normal">-</span>
      {b}
    </span>
  );
}
