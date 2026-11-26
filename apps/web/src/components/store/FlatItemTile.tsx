import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { ImagePlaceholderIcon, PlusIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { Link } from "@/i18n/navigation";
import { mediaUrl } from "@/lib/media";

export interface FlatItemTileProps {
  href: string;
  name: string;
  condition?: "New" | "Used" | null;
  price: number;
  previousPrice?: number | null;
  deal?: boolean;
  soldOut?: boolean;
  thumbnailStorageKey?: string | null;
  imageSrc?: string | null;
  action?: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
  soldOutLabel?: string;
  className?: string;
}

/**
 * Desktop dense item tile WITHOUT outer card boxes (`brief.md §4`):
 * - Photo on a flat tile (`--panel-raised`)
 * - Name directly underneath (2 lines max)
 * - Price bar with condition text and add action
 * - ZERO hover lifts, ZERO photo swaps, ZERO shadows.
 */
export function FlatItemTile({
  href,
  name,
  condition = null,
  price,
  previousPrice = null,
  deal = false,
  soldOut = false,
  thumbnailStorageKey = null,
  imageSrc = null,
  action,
  onAdd,
  addLabel,
  soldOutLabel,
  className = ""
}: FlatItemTileProps) {
  const tc = useTranslations("common.condition");
  const ti = useTranslations("item");
  const tCart = useTranslations("cart");

  const resolvedSrc = imageSrc ?? (thumbnailStorageKey ? mediaUrl(thumbnailStorageKey) : null);

  return (
    <article className={`flex min-w-0 flex-col gap-2 ${soldOut ? "opacity-65" : ""}${className ? ` ${className}` : ""}`}>
      <Link
        href={href}
        aria-label={name}
        className="photo-frame flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-sm border border-line text-muted transition-colors duration-150 hover:border-line-strong"
      >
        {resolvedSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite
          <img
            src={resolvedSrc}
            alt=""
            width={320}
            height={240}
            loading="lazy"
            className={`h-full w-full object-contain p-2.5 ${soldOut ? "grayscale" : ""}`}
          />
        ) : (
          <ImagePlaceholderIcon size={56} />
        )}
      </Link>

      <Link
        href={href}
        dir="ltr"
        className="line-clamp-2 min-h-[2.5rem] text-start text-sm font-bold leading-5 text-fg transition-colors duration-150 hover:text-blue-text [unicode-bidi:isolate]"
      >
        {name}
      </Link>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Price
            amount={price}
            previousAmount={previousPrice}
            size="md"
            tone={deal ? "deal" : "default"}
            soldOut={soldOut}
          />
          {condition ? (
            <span className={`text-xs ${condition === "New" ? "font-bold text-blue-text" : "font-semibold text-muted"}`}>
              {tc(condition)}
            </span>
          ) : null}
        </div>

        {soldOut ? (
          <span className="shrink-0 text-xs font-bold text-muted">{soldOutLabel ?? ti("soldOutBadge")}</span>
        ) : action !== undefined ? (
          action
        ) : onAdd ? (
          <Button variant="primary" size="sm" icon={PlusIcon} iconOnly label={addLabel ?? tCart("add")} onClick={onAdd} />
        ) : null}
      </div>
    </article>
  );
}

/** Skeleton matching the dense `FlatItemTile` grid without outer card boxes. */
export function FlatItemTileSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <span className="aspect-square w-full animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
          <span className="h-4 w-4/5 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
          <span className="mt-1 flex items-center justify-between border-t border-line pt-2">
            <span className="h-5 w-24 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
            <span className="size-9 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
          </span>
        </div>
      ))}
    </div>
  );
}
