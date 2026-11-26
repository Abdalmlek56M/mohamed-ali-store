import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { ImagePlaceholderIcon, PlusIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { Link } from "@/i18n/navigation";
import { mediaUrl } from "@/lib/media";

export interface PriceTagRowProps {
  href?: string;
  name: string;
  condition?: "New" | "Used" | null;
  warranty?: string | null;
  price: number;
  previousPrice?: number | null;
  deal?: boolean;
  soldOut?: boolean;
  thumbnailStorageKey?: string | null;
  /** Optional direct image URL (e.g. demo or static assets); falls back to `mediaUrl(thumbnailStorageKey)`. */
  imageSrc?: string | null;
  /** Custom action button (e.g. `<AddToCartButton>`); falls back to `onAdd` when passed. */
  action?: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
  soldOutLabel?: string;
  className?: string;
}

/**
 * Counter price-tag row (`brief.md §3 & §4`):
 * Phone & list item display — rows, NEVER cards:
 * 88×88 px flat photo at start, 2-line name + plain text condition ("جديد" / "مستعمل"), large Montserrat price at end, one add action.
 */
export function PriceTagRow({
  href,
  name,
  condition = null,
  warranty = null,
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
}: PriceTagRowProps) {
  const tc = useTranslations("common.condition");
  const ti = useTranslations("item");
  const tCart = useTranslations("cart");

  const resolvedSrc = imageSrc ?? (thumbnailStorageKey ? mediaUrl(thumbnailStorageKey) : null);

  const thumb = (
    <span className="photo-frame flex size-[88px] shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line text-muted">
      {resolvedSrc ? (
        // eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite
        <img
          src={resolvedSrc}
          alt=""
          width={88}
          height={88}
          loading="lazy"
          className={`h-full w-full object-contain p-1.5 ${soldOut ? "grayscale opacity-65" : ""}`}
        />
      ) : (
        <ImagePlaceholderIcon size={28} />
      )}
    </span>
  );

  const titleNode = (
    <span dir="ltr" className="line-clamp-2 text-start text-sm font-bold leading-snug text-fg [unicode-bidi:isolate]">
      {name}
    </span>
  );

  return (
    <div
      className={`flex min-w-0 items-center gap-3 border-b border-line py-2.5 ${soldOut ? "opacity-65" : ""}${className ? ` ${className}` : ""}`}
    >
      {href ? (
        <Link href={href} className="shrink-0" tabIndex={-1} aria-hidden="true">
          {thumb}
        </Link>
      ) : (
        thumb
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {href ? (
          <Link href={href} className="transition-colors duration-150 hover:text-blue-text">
            {titleNode}
          </Link>
        ) : (
          titleNode
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          {condition ? (
            <span className={condition === "New" ? "font-bold text-blue-text" : "font-semibold text-muted"}>
              {tc(condition)}
            </span>
          ) : null}
          {condition && warranty ? <span aria-hidden="true" className="text-line-strong">·</span> : null}
          {warranty ? <span className="text-muted">{warranty}</span> : null}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <Price
          amount={price}
          previousAmount={previousPrice}
          size="md"
          tone={deal ? "deal" : "default"}
          soldOut={soldOut}
        />
        {soldOut ? (
          <span className="text-xs font-bold text-muted">{soldOutLabel ?? ti("soldOutBadge")}</span>
        ) : action !== undefined ? (
          action
        ) : onAdd ? (
          <Button variant="primary" size="sm" icon={PlusIcon} onClick={onAdd}>
            {addLabel ?? tCart("add")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Skeleton shaped exactly like a real `PriceTagRow` (`88px` tile + two lines + price & button). */
export function PriceTagRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line py-2.5">
          <span className="size-[88px] shrink-0 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="h-4 w-3/4 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
            <span className="h-3 w-1/3 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1.5">
            <span className="h-5 w-20 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
            <span className="h-8 w-16 animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none" />
          </span>
        </div>
      ))}
    </div>
  );
}
