import { useTranslations } from "next-intl";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ds/Button";
import type { Size } from "@/components/ds/variants";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";

export interface OrderWhatsApp {
  /** Store WhatsApp number (digits); none = no link. */
  number: string | null;
  /** The owner's order template from settings (empty = the plain message). */
  template: string;
}

interface OrderWhatsAppLinkProps {
  whatsApp: OrderWhatsApp;
  reference: string;
  label: string;
  variant?: "solid" | "outline";
  size?: Size;
  className?: string;
}

/** "Ask about this order" on WhatsApp, with the order reference in the message. */
export function OrderWhatsAppLink({ whatsApp, reference, label, variant = "solid", size = "md", className }: OrderWhatsAppLinkProps) {
  const t = useTranslations("tracking");
  if (!whatsApp.number) return null;
  const text = fillTemplate(whatsApp.template, { order: reference }) || t("whatsAppMessage", { reference });

  return (
    <Button href={whatsAppUrl(whatsApp.number, text)} {...NEW_TAB} variant={variant === "solid" ? "whatsapp" : "outline"} size={size} iconStart={MessageCircle} className={className}>
      {label}
    </Button>
  );
}
