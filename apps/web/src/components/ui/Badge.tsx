import type { ComponentType, ReactNode } from "react";

export type BadgeTone = "neutral" | "primary" | "deal" | "success" | "warning" | "danger" | "info";

export interface BadgeProps {
  tone?: BadgeTone;
  /** Deprecated prop kept optional for unmigrated Phase 1–4 callers; `brief.md §4.1` forbids icons inside tags. */
  icon?: ComponentType<{ size?: number }>;
  className?: string;
  children: ReactNode;
}

const SQUARE_COLOR: Record<Exclude<BadgeTone, "deal" | "neutral" | "primary">, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-blue"
};

/**
 * Counter text tag (`brief.md §4.1`):
 * - `deal`: `--cyan` fill, dark text, one 45° diagonal cut corner, NO icons inside.
 * - `neutral`: outline-only 45° diagonal cut tag (`--line-strong` continuous stroke).
 * - `primary`: `--blue`-outlined 45° diagonal cut tag.
 * - `success` / `warning` / `danger` / `info`: small 8 px coloured square + plain bold text.
 */
export function Badge({ tone = "neutral", className = "", children }: BadgeProps) {
  if (tone === "deal") {
    return <span className={`tag-cut-cyan${className ? ` ${className}` : ""}`}>{children}</span>;
  }

  if (tone === "neutral" || tone === "primary") {
    return (
      <span className={`tag-cut-frame ${tone === "primary" ? "tag-cut-frame-blue" : ""}${className ? ` ${className}` : ""}`}>
        <span className={`tag-cut-body ${tone === "primary" ? "text-blue-text" : ""}`}>{children}</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-xs font-bold leading-none text-fg${className ? ` ${className}` : ""}`}>
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-[2px] ${SQUARE_COLOR[tone]}`} />
      <span>{children}</span>
    </span>
  );
}
