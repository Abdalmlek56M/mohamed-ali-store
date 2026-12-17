import { Inbox, RefreshCw } from "lucide-react";
import type { ComponentType } from "react";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Skeleton } from "@/components/ds/Skeleton";
import { ICON_STROKE } from "@/components/ds/variants";

/** A card-shaped placeholder that holds the place of a panel while it loads (reduced motion stops the shimmer). */
export function LoadingCard({ className = "h-64", label }: { className?: string; label?: string }) {
  return label ? (
    <div role="status" aria-label={label}>
      <Skeleton className={`w-full rounded-2xl ${className}`} />
    </div>
  ) : (
    <Skeleton className={`w-full rounded-2xl ${className}`} />
  );
}

/** A failed load: what failed and one retry action. */
export function ErrorPanel({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }) {
  return (
    <Alert
      tone="danger"
      action={
        <Button variant="outline" size="sm" iconStart={RefreshCw} onClick={onRetry}>
          {retryLabel}
        </Button>
      }
    >
      {message}
    </Alert>
  );
}

/** Nothing to list: an outline icon in a circle and one line, in a bordered card. */
export function EmptyPanel({ message, icon: Icon }: { message: string; icon?: ComponentType<{ size?: number }> }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface px-4 py-12 text-center text-text-2 shadow-xs ring-1 ring-border/60">
      <span aria-hidden="true" className="inline-flex size-12 items-center justify-center rounded-full bg-surface-3 text-text-2">
        {Icon ? <Icon size={22} /> : <Inbox className="size-6" strokeWidth={ICON_STROKE} />}
      </span>
      <p className="text-body font-medium text-text-2">{message}</p>
    </div>
  );
}
