import type { ComponentType } from "react";

/** Outlined monitor-shaped icon badge above an empty state (no infinite breathing ring). */
export function EmptyIcon({ icon: Glyph }: { icon: ComponentType<{ size?: number }> }) {
  return (
    <span aria-hidden="true" className="flex size-13 items-center justify-center rounded-md border border-line-strong bg-panel-raised text-muted">
      <Glyph size={24} />
    </span>
  );
}
