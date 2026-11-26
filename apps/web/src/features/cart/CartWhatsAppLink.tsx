"use client";

import { MessageCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { whatsAppUrl } from "@/lib/contact";
import { formatEgp } from "@/lib/format";
import { useCart } from "./cart-context";
import { cartWhatsAppText } from "./cart-rules";

/** "Order on WhatsApp": opens a chat with the whole cart in the message (orders mostly close on WhatsApp). No store number = nothing. */
export function CartWhatsAppLink({ number }: { number: string | null }) {
  const t = useTranslations("cart.whatsApp");
  const locale = useLocale();
  const { lines } = useCart();
  if (!number || lines.length === 0) return null;
  const text = cartWhatsAppText(lines, { intro: t("intro"), total: t("total") }, (amount) => formatEgp(amount, locale));

  return (
    <Button href={whatsAppUrl(number, text)} target="_blank" rel="noopener noreferrer" variant="whatsapp" fullWidth iconStart={MessageCircle}>
      {t("cta")}
    </Button>
  );
}
