'use client';

export interface BarDatum {
  label: string;
  value: number;
}

/**
 * Minimal dependency-free vertical bar chart using flexbox + Tailwind.
 * Good enough for the MVP's basic analytics.
 */
export function BarChart({
  data,
  emptyLabel = 'No data',
}: {
  data: BarDatum[];
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const hasData = data.some((d) => d.value > 0);

  return (
    <div>
      <div className="flex h-40 items-end gap-1">
        {data.map((d, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1">
            <div
              className="w-full rounded-t bg-zinc-900 dark:bg-zinc-100"
              style={{ height: `${(d.value / max) * 100}%` }}
              title={`${d.label}: ${d.value}`}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1">
        {data.map((d, i) => (
          <div
            key={i}
            className="flex-1 text-center text-[10px] text-zinc-400"
            title={d.label}
          >
            {d.label}
          </div>
        ))}
      </div>
      {!hasData && (
        <p className="mt-2 text-center text-xs text-zinc-400">{emptyLabel}</p>
      )}
    </div>
  );
}
