"use client";

import Image from "next/image";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Ticket } from "@/components/store/Ticket";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CartIcon, WhatsAppIcon } from "@/components/ui/icons";
import { useCart } from "@/features/cart/cart-context";
import { buildCartLine } from "./demo-cart";
import type { DemoBundleTicket } from "./demo-data";

/** A bundle as a `Ticket`: photo, parts, optional add-ons with their own price, the total and the add action. */
export function DemoBundleTicket({ bundle }: { bundle: DemoBundleTicket }) {
  const locale = useLocale();
  const t = useTranslations("kitPages.home");
  const tCart = useTranslations("cart");
  const cart = useCart();
  const pick = (text: { ar: string; en: string }) => (locale === "ar" ? text.ar : text.en);
  const [selected, setSelected] = useState<readonly string[]>(() => bundle.addons.filter((addon) => addon.defaultSelected).map((addon) => addon.id));

  const extra = bundle.addons.reduce((sum, addon) => sum + (selected.includes(addon.id) ? addon.price : 0), 0);
  const total = bundle.basePrice + extra;
  const previous = bundle.previousPrice ? bundle.previousPrice + extra : null;
  const title = pick(bundle.title);

  return (
    <Ticket
      className="h-full"
      featured={bundle.featured}
      title={title}
      tag={pick(bundle.tag)}
      parts={bundle.parts.map((part) => ({ key: part.name, name: part.name, condition: part.condition }))}
      addonsLabel={t("bundleAddons")}
      addons={bundle.addons.map((addon) => ({
        id: addon.id,
        name: pick(addon.name),
        price: addon.price,
        selected: selected.includes(addon.id),
        onToggle: () => setSelected((current) => (current.includes(addon.id) ? current.filter((id) => id !== addon.id) : [...current, addon.id]))
      }))}
      total={total}
      previousTotal={previous}
      totalLabel={t("bundleTotal")}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="primary" icon={CartIcon} onClick={() => cart.add(buildCartLine(bundle.id, title, total, 3))}>
            {tCart("add")}
          </Button>
          <ButtonLink href="https://wa.me/201021784472" external variant="whatsapp" iconOnly icon={WhatsAppIcon} label={t("askWhatsApp")} />
        </div>
      }
    >
      <div className="photo-frame relative order-first aspect-[16/9] overflow-hidden rounded-sm border border-line">
        <Image src={bundle.photo} alt={title} fill sizes="(min-width: 1024px) 28vw, 80vw" className="object-contain p-2" />
        {bundle.endsAtLabel ? (
          <span className="price-num absolute bottom-2 start-2 border border-line-strong bg-canvas/95 px-2 py-1 text-[11px] font-extrabold text-cyan-text">
            {pick(bundle.endsAtLabel)}
          </span>
        ) : null}
      </div>
    </Ticket>
  );
}
