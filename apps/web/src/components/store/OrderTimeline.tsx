export type OrderTimelineState = "done" | "current" | "upcoming" | "cancelled";

export interface OrderTimelineStep {
  key: string;
  label: string;
  state: OrderTimelineState;
  /** Formatted timestamp shown in tabular Montserrat (`brief.md §4.1`). */
  timestamp?: string | null;
  note?: string | null;
}

const SQUARE_CLASS: Record<OrderTimelineState, string> = {
  done: "border-cyan bg-cyan text-on-cyan",
  current: "border-blue bg-blue text-on-blue",
  upcoming: "border-line-strong bg-canvas text-transparent",
  cancelled: "border-danger bg-danger text-on-danger"
};

/**
 * Counter vertical order tracking timeline (`brief.md §4.1`):
 * Sharp squares on a 2 px vertical line (no circles, no pulse), dates in tabular Montserrat.
 */
export function OrderTimeline({ steps, className = "" }: { steps: readonly OrderTimelineStep[]; className?: string }) {
  return (
    <ol className={`m-0 flex list-none flex-col p-0 ${className}`}>
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <li key={step.key} aria-current={step.state === "current" ? "step" : undefined} className="flex gap-3.5">
            <span className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[2px] border-2 ${SQUARE_CLASS[step.state]}`}
              >
                {step.state === "done" ? (
                  <svg width={10} height={10} viewBox="0 0 12 12" fill="none">
                    <path d="M2 6.5L4.5 9L10 2.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
                  </svg>
                ) : null}
              </span>
              {!last ? (
                <span
                  aria-hidden="true"
                  className={`w-0.5 flex-1 ${step.state === "done" ? "bg-cyan" : "bg-line-strong"}`}
                />
              ) : null}
            </span>

            <span className={`flex min-w-0 flex-1 flex-col gap-0.5 ${last ? "pb-0" : "pb-5"} ${step.state === "upcoming" ? "text-muted" : "text-fg"}`}>
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <b className="text-sm font-extrabold">{step.label}</b>
                {step.timestamp ? (
                  <span dir="ltr" className="price-num text-xs font-bold text-muted">
                    {step.timestamp}
                  </span>
                ) : null}
              </span>
              {step.note ? <span className="text-xs text-muted">{step.note}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
