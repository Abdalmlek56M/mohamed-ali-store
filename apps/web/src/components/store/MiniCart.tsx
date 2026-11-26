"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { ButtonLink, IconButton } from "@/components/ui/Button";
import { ArrowEndIcon, ImagePlaceholderIcon, TrashIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { Sheet } from "@/components/ui/Sheet";
import { useCart } from "@/features/cart/cart-context";
import { mediaUrl } from "@/lib/media";

/**
 * Mini cart (`brief.md §4`): a side drawer at the end that opens right after "add to cart" and lists the lines with quantity,
 * the total, and the way on to the cart page or the checkout. It closes with the close button, Escape or a click outside.
 */
export function MiniCart() {
  const t = useTranslations("store.miniCart");
  const tCart = useTranslations("cart");
  const tc = useTranslations("common");
  const { lines, subtotal, count, addedModel, dismissToast, remove, setQuantity } = useCart();

  return (
    <Sheet
      open={Boolean(addedModel)}
      onClose={dismissToast}
      label={t("title")}
      title={t("titleWithCount", { count })}
      closeLabel={tc("close")}
      edge="end"
      fullHeight
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-muted">{tCart("total")}</span>
            <Price amount={subtotal} size="lg" tone="deal" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ButtonLink href="/cart" variant="secondary" onClick={dismissToast}>
              {tCart("viewCart")}
            </ButtonLink>
            <ButtonLink href="/checkout" variant="primary" icon={ArrowEndIcon} onClick={dismissToast}>
              {tCart("checkout")}
            </ButtonLink>
          </div>
        </div>
      }
    >
      {lines.length === 0 ? <p className="m-0 p-4 text-sm text-muted">{tCart("empty")}</p> : null}
      <ul className="m-0 flex list-none flex-col p-0">
        {lines.map((line) => {
          const src = line.thumbnailStorageKey ? mediaUrl(line.thumbnailStorageKey) : null;
          const highlighted = line.modelName === addedModel;
          return (
            <li
              key={`${line.code}-${line.priceOption}`}
              className={`flex min-w-0 gap-3 border-b border-line px-4 py-3.5 ${highlighted ? "bg-blue-soft" : ""}`}
            >
              <span className="photo-frame relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line text-muted">
                {src ? <Image src={src} alt="" fill sizes="80px" className="object-contain p-1.5" /> : <ImagePlaceholderIcon size={36} />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="line-clamp-2 text-sm font-bold leading-snug text-fg [overflow-wrap:anywhere] [unicode-bidi:isolate]">{line.modelName}</span>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <QuantityStepper
                    size="sm"
                    value={line.quantity}
                    max={Math.max(1, line.maxQuantity)}
                    onChange={(next) => setQuantity(line.code, line.priceOption, next)}
                    label={tCart("quantity")}
                    decreaseLabel={tCart("decrease")}
                    increaseLabel={tCart("increase")}
                  />
                  <Price amount={line.unitPrice * line.quantity} size="md" />
                </span>
              </span>
              <IconButton
                icon={TrashIcon}
                label={tCart("removeAria", { model: line.modelName })}
                variant="tertiary"
                size="sm"
                onClick={() => remove(line.code, line.priceOption)}
              />
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
