"use client";

import type { ComponentType, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/Button";
import { CartIcon } from "@/components/ui/icons";
import { useRouter } from "@/i18n/navigation";
import { useCart } from "./cart-context";
import type { CartLine } from "./cart-rules";

interface AddToCartButtonProps {
  line: CartLine;
  /** Navigates straight to `/cart` after adding (for "Buy now" actions — cart is a page, never a side drawer). */
  thenOpenCart?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ComponentType<{ size?: number }> | null;
  className?: string;
  children?: ReactNode;
}

/** Adds one line to the cart (the mini cart drawer opens and confirms it); `thenOpenCart` navigates to `/cart`. */
export function AddToCartButton({
  line,
  thenOpenCart = false,
  variant = "primary",
  size = "md",
  icon = CartIcon,
  className,
  children
}: AddToCartButtonProps) {
  const t = useTranslations("cart");
  const router = useRouter();
  const { add, dismissToast } = useCart();

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      icon={icon ?? undefined}
      className={className}
      onClick={() => {
        add(line);
        if (thenOpenCart) {
          dismissToast();
          router.push("/cart");
        }
      }}
    >
      {children ?? t("add")}
    </Button>
  );
}
