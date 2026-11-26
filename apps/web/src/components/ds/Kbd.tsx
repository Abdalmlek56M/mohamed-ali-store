import type { ReactNode } from "react";

/** A keyboard key hint, e.g. "Esc" or "/". */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-border-strong bg-surface-2 px-1 font-sans text-caption text-text-2">
      {children}
    </kbd>
  );
}
