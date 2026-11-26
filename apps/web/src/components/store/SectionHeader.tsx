import type { ReactNode } from "react";
import { ArrowEndIcon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";

export interface SectionHeaderProps {
  title: ReactNode;
  id?: string;
  /** "عرض الكل" link; omitted when the section has nowhere to go. */
  href?: string;
  viewAllLabel?: string;
  /** Optional line under the title (end date of an offer, item count). */
  note?: ReactNode;
  className?: string;
}

/** Section title of the commercial store pages: a slanted blue marker (the 45° stroke), the title and the "view all" link at the end. */
export function SectionHeader({ title, id, href, viewAllLabel, note, className = "" }: SectionHeaderProps) {
  return (
    <div className={`flex min-w-0 items-end justify-between gap-3 ${className}`}>
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="h-7 w-1.5 shrink-0 -skew-x-[22deg] bg-blue rtl:skew-x-[22deg]" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={id} className="m-0 scroll-mt-24 type-page-title text-fg">
            {title}
          </h2>
          {note ? <span className="type-label">{note}</span> : null}
        </div>
      </div>
      {href && viewAllLabel ? (
        <Link
          href={href}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-extrabold text-blue-text no-underline decoration-2 underline-offset-4 hover:underline"
        >
          {viewAllLabel}
          <ArrowEndIcon size={15} />
        </Link>
      ) : null}
    </div>
  );
}
