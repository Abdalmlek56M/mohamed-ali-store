import type { ComponentType, ReactNode } from "react";
import { BreadcrumbLine, type BreadcrumbSegment } from "./BreadcrumbLine";

export type BreadcrumbItem = BreadcrumbSegment;

export interface PageHeaderProps {
  title: ReactNode;
  lead?: ReactNode;
  breadcrumb?: readonly BreadcrumbItem[];
  breadcrumbLabel?: string;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
  below?: ReactNode;
  icon?: ComponentType<{ size?: number }>;
  eyebrow?: ReactNode;
  titleDir?: "ltr" | "rtl" | "auto";
  contained?: boolean;
  /** Deprecated prop kept as a no-op until Phases 1–4 migrate page callers. */
  atmosphere?: boolean;
  className?: string;
}

/** Storefront page header (`brief.md §4.1`): single-line back + path breadcrumb, bold title, concise lead, and actions. */
export function PageHeader({
  title,
  lead,
  breadcrumb,
  breadcrumbLabel,
  backHref,
  backLabel,
  actions,
  below,
  icon: Icon,
  eyebrow,
  titleDir,
  contained = true,
  className = ""
}: PageHeaderProps) {
  return (
    <header className={`${contained ? "shell " : ""}flex flex-col gap-3 pb-5 pt-6 md:pt-8${className ? ` ${className}` : ""}`}>
      {breadcrumb && breadcrumb.length > 0 ? (
        <BreadcrumbLine
          items={breadcrumb}
          backHref={backHref}
          backLabel={backLabel}
          ariaLabel={breadcrumbLabel}
          titleDir={titleDir}
        />
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          {eyebrow ? <div className="type-label font-semibold">{eyebrow}</div> : null}
          <h1 dir={titleDir} className="m-0 flex items-center gap-2.5 type-page-title text-fg">
            {Icon ? (
              <span aria-hidden="true" className="inline-flex shrink-0 text-blue-text">
                <Icon size={24} />
              </span>
            ) : null}
            <span>{title}</span>
          </h1>
          {lead ? <p className="m-0 max-w-[65ch] text-sm leading-6 text-muted">{lead}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {below}
    </header>
  );
}
