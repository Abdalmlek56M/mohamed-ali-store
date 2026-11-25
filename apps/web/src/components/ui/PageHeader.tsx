import type { ComponentType, ReactNode } from "react";
import { Link } from "@/i18n/navigation";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface PageHeaderProps {
  title: ReactNode;
  lead?: ReactNode;
  breadcrumb?: readonly BreadcrumbItem[];
  breadcrumbLabel?: string;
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

/** Storefront page header: optional breadcrumb, bold title, single lead sentence, and page actions. */
export function PageHeader({
  title,
  lead,
  breadcrumb,
  breadcrumbLabel,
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
        <nav aria-label={breadcrumbLabel} className="text-[13px] text-muted">
          <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0">
            {breadcrumb.map((item, index) => (
              <li key={`${item.label}-${index}`} className="flex items-center gap-2">
                {index > 0 ? <span aria-hidden="true" className="text-line-strong">/</span> : null}
                {item.href ? (
                  <Link href={item.href} className="hover:text-fg hover:underline">
                    {item.label}
                  </Link>
                ) : (
                  <span aria-current="page" dir={titleDir}>
                    {item.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          {eyebrow ? <div className="type-label flex items-center gap-2 font-bold text-blue-text">{eyebrow}</div> : null}
          <h1 dir={titleDir} className="m-0 flex min-w-0 items-center gap-2.5 type-page-title">
            {Icon ? <span aria-hidden="true" className="flex text-blue-text"><Icon size={24} /></span> : null}
            <span className="min-w-0 [unicode-bidi:isolate]">{title}</span>
          </h1>
          {lead ? <p className="m-0 max-w-[68ch] text-sm leading-6 text-muted">{lead}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {below}
    </header>
  );
}
