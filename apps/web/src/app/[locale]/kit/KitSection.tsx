import type { ReactNode } from "react";

/** A numbered-less showcase section with an anchor for the side index. */
export function KitSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-border py-10 first:border-t-0 first:pt-0">
      <h2 className="font-display text-h2 text-text">{title}</h2>
      <div className="mt-6 flex flex-col gap-10">{children}</div>
    </section>
  );
}

/** A titled group inside a section. */
export function KitBlock({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="font-display text-h3 text-text">{title}</h3>
        {note ? <p className="mt-1 text-small text-text-3">{note}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** One captioned example: the caption names the state or variant. */
export function KitCell({ caption, children, className }: { caption: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="mb-2 text-caption text-text-3">{caption}</p>
      {children}
    </div>
  );
}
