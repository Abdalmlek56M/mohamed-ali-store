import { ArrowRight, Check, ImageOff } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { formatAmount } from "@/lib/format";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Price } from "./Price";
import { cx, ICON_STROKE } from "./variants";

export interface DealCardData {
  id: string;
  title: string;
  href: string;
  /** Photo; without one the tile shows a neutral placeholder icon. */
  imageSrc?: string;
  /** Names of the parts shown in the list. */
  parts: string[];
  /** Parts in all, when the list shows only the main ones; defaults to the list length. */
  partCount?: number;
  price: number;
  /** Price of the parts bought one by one; the saving is shown only when it is higher. */
  previousPrice?: number;
  /** Badge on the photo; defaults to "Bundle". */
  badge?: string;
  /** Button label; defaults to "View Deal". */
  ctaLabel?: string;
}

interface DealCardProps {
  deal: DealCardData;
  className?: string;
}

/**
 * A bundle: photo tile with the brand corner cut and the saving on it, title and parts count, the parts, the bundle
 * price and the link to the deal.
 */
export function DealCard({ deal, className }: DealCardProps) {
  const t = useTranslations("ds");
  const saving = deal.previousPrice !== undefined && deal.previousPrice > deal.price ? deal.previousPrice - deal.price : 0;

  return (
    <article
      className={cx(
        "group/deal flex flex-col gap-4 rounded-md border border-border bg-surface p-3 transition-[border-color,box-shadow] duration-200 ease-standard hover:border-border-strong hover:shadow-md",
        className
      )}
    >
      <div className="cut-corner relative aspect-4/3 overflow-hidden rounded-sm bg-photo">
        {deal.imageSrc ? (
          <Image
            src={deal.imageSrc}
            alt=""
            fill
            sizes="(min-width: 1280px) 25vw, (min-width: 768px) 40vw, 100vw"
            className="object-cover transition-transform duration-200 ease-standard group-hover/deal:scale-104 motion-reduce:transition-none"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-text-3">
            <ImageOff className="size-12" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
        <div className="absolute start-2 top-2 flex flex-wrap gap-1.5">
          <Badge tone="brand" appearance="solid">
            {deal.badge ?? t("bundle")}
          </Badge>
          {saving > 0 ? (
            <Badge tone="sale" appearance="solid">
              <span className="font-price tabular-nums">{t("save", { amount: `${formatAmount(saving)} ${t("currency")}` })}</span>
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 px-1 pb-1">
        <div className="flex flex-col gap-0.5">
          <span className="text-caption font-semibold text-text-3">{t("bundleParts", { count: deal.partCount ?? deal.parts.length })}</span>
          <h3 dir="auto" className="font-display text-h3 text-text">
            {deal.title}
          </h3>
        </div>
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
        <div className="mt-auto flex flex-col gap-3 border-t border-border pt-3">
          <Price amount={deal.price} previousAmount={deal.previousPrice} />
          <Button href={deal.href} fullWidth iconEnd={ArrowRight} flipIconEnd>
            {deal.ctaLabel ?? t("viewDeal")}
          </Button>
        </div>
      </div>
    </article>
  );
}
