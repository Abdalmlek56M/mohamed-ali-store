import { ImageOff, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { IconButton } from "./IconButton";
import { Price } from "./Price";
import { QuantityStepper } from "./QuantityStepper";
import { cx, ICON_STROKE } from "./variants";

export interface CartLineData {
  id: string;
  name: string;
  /** Missing link: the name is plain text (an order line of an item that may no longer be sold). */
  href?: string;
  /** Missing photo: an icon is shown on the tile. */
  imageSrc?: string;
  spec?: string;
  unitPrice: number;
  quantity: number;
  /** Highest quantity that can be ordered. */
  maxQuantity?: number;
}

type CartLineProps = { line: CartLineData; className?: string } & (
  | { readOnly?: false; onQuantityChange: (id: string, quantity: number) => void; onRemove: (id: string) => void }
  /** An order line: the quantity is text, no stepper and no remove. */
  | { readOnly: true }
);

const TILE =
  "flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-photo p-2 shadow-2xs transition-transform duration-300 ease-standard hover:scale-[1.03] sm:size-24";

/** One cart row: cleanly rounded thumbnail, structured title/spec/price separation, quantity stepper & remove. */
export function CartLine(props: CartLineProps) {
  const { line, className } = props;
  const t = useTranslations("ds");
  const photo = line.imageSrc ? (
    /* eslint-disable-next-line @next/next/no-img-element -- intrinsic aspect ratio rounds opaque camera photos cleanly */
    <img src={line.imageSrc} alt="" loading="lazy" className="max-h-full max-w-full h-auto w-auto rounded-lg object-contain" />
  ) : (
    <span className="flex items-center justify-center text-text-3">
      <ImageOff className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
    </span>
  );

  return (
    <div className={cx("items-start gap-x-3.5 gap-y-2 py-4 sm:gap-4", props.readOnly ? "flex" : "grid grid-cols-[5rem_minmax(0,1fr)] sm:flex", className)}>
      {line.href ? (
        <Link href={line.href} aria-hidden="true" tabIndex={-1} className={TILE}>
          {photo}
        </Link>
      ) : (
        <span className={TILE}>{photo}</span>
      )}
      <div className={cx("min-w-0 flex-1 flex-col gap-2", props.readOnly ? "flex" : "contents sm:flex")}>
        <div className="flex min-w-0 items-start justify-between gap-2 [overflow-wrap:anywhere]">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {line.href ? (
              <Link href={line.href} dir="auto" className="line-clamp-2 text-start text-small font-bold leading-snug text-text transition-colors duration-200 hover:text-link sm:text-body">
                <bdi>{line.name}</bdi>
              </Link>
            ) : (
              <p dir="auto" className="line-clamp-2 text-start text-small font-bold leading-snug text-text sm:text-body">
                <bdi>{line.name}</bdi>
              </p>
            )}
            {line.spec ? (
              <p dir="auto" className="text-start text-caption font-medium text-text-3">
                {line.spec}
              </p>
            ) : null}
          </div>
          {!props.readOnly ? (
            <IconButton
              icon={Trash2}
              size="sm"
              label={t("removeItem")}
              onClick={() => props.onRemove(line.id)}
              className="-mt-1 shrink-0 rounded-xl max-sm:min-h-11 max-sm:min-w-11 text-text-3 hover:bg-danger-soft hover:text-danger"
            />
          ) : null}
        </div>

        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
          <Price amount={line.unitPrice * line.quantity} size="sm" className="shrink-0 sm:[&_.text-price-sm]:text-price" />
          {props.readOnly ? (
            <span
              dir="ltr"
              aria-label={`${t("quantity")}: ${line.quantity}`}
              className="inline-flex h-7 shrink-0 items-center rounded-full bg-surface-2 px-2.5 font-price text-small font-bold tabular-nums text-text"
            >
              ×{line.quantity}
            </span>
          ) : line.maxQuantity === 1 ? (
            <span
              dir="ltr"
              aria-label={t("onePiece")}
              className="inline-flex h-8 shrink-0 items-center rounded-full bg-surface-2 px-3 font-price text-caption font-bold tabular-nums text-text ring-1 ring-border/60"
            >
              ×{line.quantity}
            </span>
          ) : (
            <div className="shrink-0">
              <QuantityStepper mobileTouch size="sm" value={line.quantity} min={1} max={line.maxQuantity} onChange={(next) => props.onQuantityChange(line.id, next)} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
