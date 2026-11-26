export interface HorizontalBarItem {
  key: string;
  label: string;
  value: number;
  formattedValue: string;
  tone?: "blue" | "cyan" | "muted";
}

const FILL_TONE = {
  blue: "bg-blue",
  cyan: "bg-cyan",
  muted: "bg-line-strong"
} as const;

/**
 * Horizontal bar list with tabular Montserrat figures (`brief.md §4.1`):
 * Replaces SVG donut charts across analytics and summaries.
 */
export function HorizontalBarList({ items, className = "" }: { items: readonly HorizontalBarItem[]; className?: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <ul className={`m-0 flex list-none flex-col gap-3 p-0 ${className}`}>
      {items.map((item) => {
        const pct = Math.max(2, Math.round((item.value / max) * 100));
        return (
          <li key={item.key} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="truncate font-bold text-fg">{item.label}</span>
              <span dir="ltr" className="price-num shrink-0 font-extrabold text-fg">
                {item.formattedValue}
              </span>
            </div>
            <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-[2px] bg-panel-raised">
              <div className={`h-full ${FILL_TONE[item.tone ?? "blue"]}`} style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
