export type Segment = { key: string; label: string; value: number; className: string };

/** One whole split into states (docs/DESIGN.md › SegmentedBar): 28px, 2px gaps, count inside, legend below. */
export function SegmentedBar({
  segments,
  numberFormat,
}: {
  segments: Segment[];
  numberFormat: (n: number) => string;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const label = segments.map((s) => `${s.label}: ${numberFormat(s.value)}`).join("، ");
  const visible = segments.filter((s) => s.value > 0);
  return (
    <div>
      <div role="img" aria-label={label} className="flex h-7 gap-0.5">
        {total === 0 ? (
          <div className="flex-1 rounded-chip bg-surface-2" />
        ) : (
          visible.map((s) => (
            <div
              key={s.key}
              className={`num flex min-w-7 items-center justify-center rounded-chip text-[13px] font-medium ${s.className}`}
              style={{ flexGrow: s.value, flexBasis: 0 }}
            >
              {numberFormat(s.value)}
            </div>
          ))
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        {segments.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span aria-hidden className={`inline-block size-2.5 rounded-sm ${s.className}`} />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
