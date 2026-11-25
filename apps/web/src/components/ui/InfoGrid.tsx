import type { ComponentType, ReactNode } from "react";
import { CopyButton } from "./CopyButton";

export type InfoColumns = 1 | 2 | 3;

const COLUMNS: Record<InfoColumns, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-2 md:grid-cols-3"
};

interface InfoGridProps {
  columns?: InfoColumns;
  className?: string;
  children: ReactNode;
}

/** Label-above-value definition list grid. */
export function InfoGrid({ columns = 2, className = "", children }: InfoGridProps) {
  return <dl className={`m-0 grid gap-x-6 gap-y-4 ${COLUMNS[columns]}${className ? ` ${className}` : ""}`}>{children}</dl>;
}

interface InfoFieldProps {
  label: string;
  value: ReactNode;
  icon?: ComponentType<{ size?: number }>;
  ltr?: boolean;
  wide?: boolean;
  copy?: { label: string; copiedLabel: string; value: string };
  className?: string;
}

export function InfoField({ label, value, icon: Icon, ltr = false, wide = false, copy, className = "" }: InfoFieldProps) {
  const empty = value === null || value === undefined || value === "";
  if (empty) return null;
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${wide ? "col-span-full" : ""}${className ? ` ${className}` : ""}`}>
      <dt className="flex items-center gap-1.5 type-label">
        {Icon ? <span aria-hidden="true" className="flex"><Icon size={14} /></span> : null}
        {label}
      </dt>
      <dd className="m-0 flex min-w-0 items-center gap-1.5">
        <span
          dir={ltr ? "ltr" : "auto"}
          className={`min-w-0 type-value ${ltr ? "price-num text-start" : "[unicode-bidi:isolate]"}`}
        >
          {value}
        </span>
        {copy ? <CopyButton value={copy.value} label={copy.label} copiedLabel={copy.copiedLabel} /> : null}
      </dd>
    </div>
  );
}
