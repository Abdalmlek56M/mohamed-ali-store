"use client";

import type { ComponentType, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Skeleton } from "@/components/ds/Skeleton";
import { EmptyState as KitEmptyState } from "@/components/ui/EmptyState";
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

/** The empty state of a list, with an optional way on. */
export function EmptyState({ message, action, icon }: { message: string; action?: ReactNode; icon: ComponentType<{ size?: number }> }) {
  return <div role="status"><KitEmptyState icon={icon} title={message} action={action} /></div>;
}
