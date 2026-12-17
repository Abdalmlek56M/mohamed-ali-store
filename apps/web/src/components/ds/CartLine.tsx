import { ImageOff, Trash2 } from "lucide-react";
import Image from "next/image";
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

const TILE = "relative size-22 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-photo transition-transform duration-300 ease-standard hover:scale-[1.03] sm:size-26";

/** One cart row: photo, name, spec, quantity stepper, remove, line total. */
export function CartLine(props: CartLineProps) {
  const { line, className } = props;
  const t = useTranslations("ds");
  const photo = line.imageSrc ? (
    <Image src={line.imageSrc} alt="" fill sizes="104px" className="object-contain p-2.5" />
  ) : (
    <span className="absolute inset-0 flex items-center justify-center text-text-3">
      <ImageOff className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
    </span>
  );
  return (
    <div className={cx("flex gap-3.5 py-4.5 transition-colors duration-200 sm:gap-5", className)}>
      {line.href ? (
        <Link href={line.href} aria-hidden="true" tabIndex={-1} className={TILE}>
          {photo}
        </Link>
      ) : (
        <span className={TILE}>{photo}</span>
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            {line.href ? (
              <Link href={line.href} dir="auto" className="line-clamp-2 text-body font-semibold text-text transition-colors duration-200 hover:text-link">
                <bdi>{line.name}</bdi>
              </Link>
            ) : (
              <p dir="auto" className="line-clamp-2 text-body font-semibold text-text">
                <bdi>{line.name}</bdi>
              </p>
            )}
            {line.spec ? (
              <p dir="auto" className="truncate text-small text-text-3">
                {line.spec}
              </p>
            ) : null}
          </div>
          <Price amount={line.unitPrice * line.quantity} className="shrink-0 items-end text-end" />
        </div>
        {props.readOnly ? (
          <div className="flex items-center gap-2">
            <span
              dir="ltr"
              aria-label={`${t("quantity")}: ${line.quantity}`}
              className="inline-flex h-7 items-center rounded-full bg-surface-2 px-2.5 font-price text-small font-bold tabular-nums text-text"
            >
              ×{line.quantity}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            {line.maxQuantity === 1 ? (
              <span
                dir="ltr"
                aria-label={t("onePiece")}
                className="inline-flex h-8 items-center rounded-full bg-surface-2 px-3 font-price text-small font-bold tabular-nums text-text"
              >
                ×{line.quantity}
              </span>
            ) : (
              <QuantityStepper size="sm" value={line.quantity} min={1} max={line.maxQuantity} onChange={(next) => props.onQuantityChange(line.id, next)} />
            )}
            <IconButton icon={Trash2} size="sm" label={t("removeItem")} onClick={() => props.onRemove(line.id)} className="rounded-xl text-text-3 hover:bg-danger-soft hover:text-danger" />
          </div>
        )}
      </div>
    </div>
  );
}
