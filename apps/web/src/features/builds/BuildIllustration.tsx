import { Cpu, MemoryStick, PcCase } from "lucide-react";
import { cx, ICON_STROKE } from "@/components/ds/variants";

/** A schematic placeholder, never a substitute product photo in the gallery or product feed. */
export function BuildIllustration({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cx("relative isolate grid place-items-center overflow-hidden bg-linear-to-br from-primary-soft via-surface to-surface-2 text-link", className)}>
      <span className="absolute inset-0 -z-10 opacity-15 [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:16px_16px]" />
      <span className="relative grid aspect-square h-3/5 place-items-center rounded-full border border-primary/20 bg-primary-soft/60 ring-8 ring-primary/5">
        <PcCase className="size-3/5" strokeWidth={1.25} />
        {[Cpu, MemoryStick].map((Icon, index) => (
          <span key={index} className={cx("absolute grid size-1/3 place-items-center rounded-2xl border border-border bg-surface shadow-sm", index === 0 ? "top-0 -end-1 rotate-12" : "-start-2 bottom-0 -rotate-12")}>
            <Icon className="size-3/5" strokeWidth={ICON_STROKE} />
          </span>
        ))}
      </span>
    </span>
  );
}
