"use client";

import { Bell, Cpu, ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ds/Button";
import type { Size } from "@/components/ds/variants";
import { useCart } from "@/features/cart/cart-context";
import type { CartLine } from "@/features/cart/cart-rules";
import { NotifyMeSheet } from "@/features/requests/NotifyMeSheet";
import type { PurchaseMode } from "./product-rules";

interface PurchaseActionProps {
  mode: PurchaseMode;
  line: CartLine;
  size?: Size;
  className?: string;
}

/** The one main action of the product page: add to cart, "Notify Me" when sold out, or the builder for a part sold only inside a build. */
export function PurchaseAction({ mode, line, size = "lg", className }: PurchaseActionProps) {
  const t = useTranslations("product");
  const td = useTranslations("ds");
  const { add } = useCart();
  const [notifyOpen, setNotifyOpen] = useState(false);

  if (mode === "build") {
    return (
      <Button href={`/builder?parts=${encodeURIComponent(line.code)}`} size={size} iconStart={Cpu} className={className ? `min-h-[46px] rounded-xl ${className}` : "min-h-[46px] rounded-xl"}>
        {t("buildOnly.cta")}
      </Button>
    );
  }
  if (mode === "notify") {
    return (
      <>
        <Button size={size} iconStart={Bell} aria-haspopup="dialog" onClick={() => setNotifyOpen(true)} className={className ? `min-h-[46px] rounded-xl ${className}` : "min-h-[46px] rounded-xl"}>
          {td("notifyMe")}
        </Button>
        <NotifyMeSheet open={notifyOpen} onClose={() => setNotifyOpen(false)} target={{ itemCode: line.code, modelName: line.modelName }} />
      </>
    );
  }
  return (
    <Button size={size} iconStart={ShoppingCart} onClick={() => add(line)} className={className ? `min-h-[46px] rounded-xl ${className}` : "min-h-[46px] rounded-xl"}>
      {td("addToCart")}
    </Button>
  );
}
