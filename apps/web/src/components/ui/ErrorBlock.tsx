import { Button } from "./Button";

export interface ErrorBlockProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/**
 * Counter error state (`brief.md §4.1`):
 * One line with a danger start stripe + `"إعادة المحاولة"` — NO alert icon badge.
 */
export function ErrorBlock({ message, onRetry, retryLabel, className = "" }: ErrorBlockProps) {
  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border border-line-strong border-s-4 border-s-danger bg-panel px-4 py-3 text-sm ${className}`}
    >
      <span className="min-w-0 flex-1 font-bold text-fg">{message}</span>
      {onRetry && retryLabel ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
