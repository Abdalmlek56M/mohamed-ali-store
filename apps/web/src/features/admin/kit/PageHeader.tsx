import type { ReactNode } from "react";
import { AdminPageIcon } from "@/components/ds/AdminShell";
import { PAGE_ICON, PAGE_SURFACE } from "@/components/ds/variants";
import { Alert } from "@/components/ds/Alert";

/** Shared admin title and its local actions. */
export function PageHeader({ title, actions, compactActions = false }: { title: string; actions?: ReactNode; compactActions?: boolean }) {
  return (
    <header className={`${PAGE_SURFACE} flex min-w-0 flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-6 sm:py-5`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={PAGE_ICON}><AdminPageIcon /></span>
        <h1 className="min-w-0 font-display text-h1 font-bold text-text [overflow-wrap:anywhere]">{title}</h1>
      </div>
      {actions ? <div className={`flex min-w-0 max-w-full flex-wrap items-center gap-2 ${compactActions ? "ms-auto" : "max-sm:w-full max-sm:[&>button:only-child]:w-full"}`}>{actions}</div> : null}
    </header>
  );
}

/** A form's message for errors that belong to no field. */
export function FormMessage({ message }: { message: string | null }) {
  return message ? <Alert tone="danger">{message}</Alert> : null;
}
