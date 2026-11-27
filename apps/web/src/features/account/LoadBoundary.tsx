"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Skeleton } from "@/components/ds/Skeleton";
import type { Load } from "@/lib/hooks/use-load";

function LoadingRows() {
  return (
    <div className="flex flex-col gap-3">
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} variant="block" className="h-24 w-full rounded-md" />
      ))}
    </div>
  );
}

interface LoadBoundaryProps<T> {
  state: Load<T>;
  reload: () => void;
  children: (data: T) => ReactNode;
}

/** Loading rows, a retry card on failure, and `children(data)` once loaded. */
export function LoadBoundary<T>({ state, reload, children }: LoadBoundaryProps<T>) {
  const t = useTranslations("account.state");
  if (state.status === "loading") return <div role="status" aria-label={t("loading")}><LoadingRows /></div>;
  if (state.status === "error") {
    return (
      <Alert tone="danger" title={t("failed")} action={<Button variant="outline" size="sm" onClick={reload}>{t("retry")}</Button>} />
    );
  }
  return <>{children(state.data)}</>;
}

/** The empty state of a list in its own bordered block, with an optional hint and way on. */
export function ListEmpty({ message, hint, action, icon }: { message: string; hint?: string; action?: ReactNode; icon: LucideIcon }) {
  return <EmptyState className="rounded-md border border-border bg-surface" icon={icon} title={message} description={hint} action={action} />;
}
