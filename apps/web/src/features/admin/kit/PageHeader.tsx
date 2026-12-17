import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";

/** The top of every admin page: eyebrow above the page title, actions at the end (wrapping on phones). */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  const t = useTranslations("admin.shell");
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-text-3">{t("eyebrow")}</span>
        <h1 className="font-display text-h1 font-bold tracking-tight text-text">{title}</h1>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A form's message for errors that belong to no field. */
export function FormMessage({ message }: { message: string | null }) {
  return message ? <Alert tone="danger">{message}</Alert> : null;
}
