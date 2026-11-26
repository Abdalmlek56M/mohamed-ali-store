import type { ReactNode } from "react";
import { ScrollRail } from "@/components/ui/ScrollRail";
import { SectionHeader } from "./SectionHeader";

/** Item widths of product cards in a rail: 2 on phone (a peek of the third), 3 from 640, 4 from 1280, 5 from 1440, 6 from 1800. */
export const CARD_ITEM_CLASS =
  "w-[calc((100%-0.75rem)/2.15)] sm:w-[calc((100%-1.5rem)/3)] md:w-[calc((100%-2rem)/3)] xl:w-[calc((100%-3rem)/4)] wide:w-[calc((100%-4rem)/5)] ultra:w-[calc((100%-5rem)/6)]";

export interface ProductCarouselProps {
  title: string;
  id?: string;
  href?: string;
  viewAllLabel?: string;
  note?: ReactNode;
  previousLabel: string;
  nextLabel: string;
  /** Overrides the product-card widths (tickets and builds are wider). */
  itemClassName?: string;
  className?: string;
  children: ReactNode;
}

/** A titled rail of cards (`brief.md §4`): title, "عرض الكل", arrows, scroll-snap; every child is one slide. */
export function ProductCarousel({
  title,
  id,
  href,
  viewAllLabel,
  note,
  previousLabel,
  nextLabel,
  itemClassName = CARD_ITEM_CLASS,
  className = "",
  children
}: ProductCarouselProps) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-4 ${className}`}>
      <SectionHeader id={id} title={title} href={href} viewAllLabel={viewAllLabel} note={note} />
      <ScrollRail label={title} previousLabel={previousLabel} nextLabel={nextLabel} itemClassName={itemClassName}>
        {children}
      </ScrollRail>
    </section>
  );
}
