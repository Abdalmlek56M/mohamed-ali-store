import type { ComponentType, ReactNode } from "react";

export type CardPadding = "none" | "sm" | "md" | "lg";

const PADDING: Record<CardPadding, string> = {
  none: "",
  sm: "p-4",
  md: "p-5 md:p-6",
  lg: "p-6 md:p-8"
};

export interface CardClassOptions {
  padding?: CardPadding;
  interactive?: boolean;
  layout?: "flex" | "grid";
  className?: string;
}

/** Shared card surface: `--panel` background, crisp `--line` outline, `16px` (`rounded-md`) corners, outlines over shadows. */
export function cardClass({ padding = "md", interactive = false, layout = "flex", className = "" }: CardClassOptions = {}): string {
  const base = layout === "grid" ? "grid min-w-0 rounded-md" : "flex min-w-0 flex-col rounded-md";
  return `${base} border border-line bg-panel ${PADDING[padding]}${interactive ? " lift" : ""}${className ? ` ${className}` : ""}`;
}

type CardElement = "section" | "article" | "div" | "li" | "aside" | "nav";

export interface CardProps {
  title?: ReactNode;
  icon?: ComponentType<{ size?: number }>;
  actions?: ReactNode;
  padding?: CardPadding;
  interactive?: boolean;
  as?: CardElement;
  titleId?: string;
  id?: string;
  "aria-label"?: string;
  className?: string;
  children?: ReactNode;
}

/** Bordered surface container with optional header row (`brief.md §2 & §6`). */
export function Card({
  title,
  icon: Icon,
  actions,
  padding = "md",
  interactive = false,
  as: Element = "section",
  titleId,
  id,
  "aria-label": ariaLabel,
  className,
  children
}: CardProps) {
  const hasTitle = title !== undefined;
  return (
    <Element id={id} aria-label={ariaLabel} className={cardClass({ padding, interactive, className: `${hasTitle ? "gap-3 " : ""}${className ?? ""}` })}>
      {hasTitle || actions ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {hasTitle ? (
            <h2 id={titleId} className="m-0 flex min-w-0 items-center gap-2 type-section-title">
              {Icon ? <span aria-hidden="true" className="flex text-muted"><Icon size={18} /></span> : null}
              <span className="min-w-0">{title}</span>
            </h2>
          ) : (
            <span />
          )}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </Element>
  );
}
