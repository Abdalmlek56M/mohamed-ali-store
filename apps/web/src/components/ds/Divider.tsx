import { cx } from "./variants";

interface DividerProps {
  orientation?: "horizontal" | "vertical";
  /** Text centred on a horizontal divider ("or"). */
  label?: string;
  className?: string;
}

export function Divider({ orientation = "horizontal", label, className }: DividerProps) {
  if (orientation === "vertical") {
    return <span role="separator" aria-orientation="vertical" className={cx("inline-block w-px self-stretch bg-border", className)} />;
  }
  if (label) {
    return (
      <div role="separator" className={cx("flex items-center gap-3 text-caption text-text-3", className)}>
        <span className="h-px flex-1 bg-border" />
        {label}
        <span className="h-px flex-1 bg-border" />
      </div>
    );
  }
  return <hr className={cx("h-px border-0 bg-border", className)} />;
}
