import { AlertIcon } from "./icons";
import { Button } from "./Button";
import { Card } from "./Card";

export interface ErrorBlockProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/** Failed load block (`brief.md §4 & §6`): clear alert message and one retry button. */
export function ErrorBlock({ message, onRetry, retryLabel, className }: ErrorBlockProps) {
  return (
    <Card className={`items-start gap-3 border-danger/40 ${className ?? ""}`} padding="md">
      <div role="alert" className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-danger-soft text-danger-text">
          <AlertIcon size={18} />
        </span>
        <p className="m-0 pt-1 text-sm font-bold leading-6 text-fg">{message}</p>
      </div>
      {onRetry && retryLabel ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </Card>
  );
}
