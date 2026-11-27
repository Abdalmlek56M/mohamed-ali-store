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
  href: string;
  /** Missing photo: an icon is shown on the tile. */
  imageSrc?: string;
  spec?: string;
  unitPrice: number;
  quantity: number;
  /** Highest quantity that can be ordered. */
  maxQuantity?: number;
}

interface CartLineProps {
  line: CartLineData;
  onQuantityChange: (id: string, quantity: number) => void;
  onRemove: (id: string) => void;
  className?: string;
}

/** One cart row: photo, name, spec, quantity stepper, remove, line total. */
export function CartLine({ line, onQuantityChange, onRemove, className }: CartLineProps) {
  const t = useTranslations("ds");
  return (
    <div className={cx("flex gap-3 py-4 sm:gap-4", className)}>
      <Link href={line.href} aria-hidden="true" tabIndex={-1} className="relative size-20 shrink-0 overflow-hidden rounded-sm bg-photo sm:size-24">
        {line.imageSrc ? (
          <Image src={line.imageSrc} alt="" fill sizes="96px" className="object-contain p-2" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-text-3">
            <ImageOff className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Link href={line.href} dir="auto" className="line-clamp-2 text-body font-medium text-text hover:text-link">
              <bdi>{line.name}</bdi>
            </Link>
            {line.spec ? (
              <p dir="auto" className="truncate text-small text-text-3">
                {line.spec}
              </p>
            ) : null}
          </div>
          <Price amount={line.unitPrice * line.quantity} className="shrink-0 items-end text-end" />
        </div>
        <div className="flex items-center justify-between gap-3">
          {line.maxQuantity === 1 ? (
            <span className="text-small text-text-3">{t("onePiece")}</span>
          ) : (
            <QuantityStepper size="sm" value={line.quantity} min={1} max={line.maxQuantity} onChange={(next) => onQuantityChange(line.id, next)} />
          )}
          <IconButton icon={Trash2} size="sm" label={t("removeItem")} onClick={() => onRemove(line.id)} />
        </div>
      </div>
    </div>
  );
}
