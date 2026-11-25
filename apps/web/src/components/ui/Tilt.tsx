import type { ReactNode } from "react";

/** Plain pass-through wrapper kept until Phase 1 replaces home tiles (`brief.md §4`: purposeful motion only, no 3D card tilt). */
export function Tilt({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={className}>{children}</div>;
}
