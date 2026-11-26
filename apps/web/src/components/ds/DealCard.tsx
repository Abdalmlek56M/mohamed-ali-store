import { ArrowRight, Check } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Price } from "./Price";
import { cx, ICON_STROKE } from "./variants";

export interface DealCardData {
  id: string;
  title: string;
  href: string;
  imageSrc: string;
  /** Names of the parts in the bundle. */
  parts: string[];
  price: number;
  previousPrice: number;
}

interface DealCardProps {
  deal: DealCardData;
  className?: string;
}

/** A bundle: photo, parts list, bundle price with the saving, link to the deal. */
export function DealCard({ deal, className }: DealCardProps) {
  const t = useTranslations("ds");
  return (
    <article className={cx("flex flex-col overflow-hidden rounded-md border border-border bg-surface transition-[border-color,box-shadow] duration-200 ease-standard hover:border-border-strong hover:shadow-md", className)}>
      <div className="relative aspect-video bg-surface-2">
        <Image src={deal.imageSrc} alt="" fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-contain p-4" />
        <Badge tone="brand" appearance="solid" className="absolute start-3 top-3">
          {t("bundle")}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 dir="auto" className="font-display text-h3 text-text">
          {deal.title}
        </h3>
        <ul className="flex flex-col gap-1.5">
          {deal.parts.map((part) => (
            <li key={part} className="flex items-start gap-2 text-small text-text-2">
              <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span dir="auto" className="min-w-0">
                <bdi>{part}</bdi>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex flex-col gap-3 pt-2">
          <Price amount={deal.price} previousAmount={deal.previousPrice} showSaving />
          <Button href={deal.href} variant="outline" fullWidth iconEnd={ArrowRight} flipIconEnd>
            {t("viewDeal")}
          </Button>
        </div>
      </div>
    </article>
  );
}
