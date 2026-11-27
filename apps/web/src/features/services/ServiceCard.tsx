import { ArrowLeftRight, HelpCircle, Inbox, MessageCircle, Settings, ShieldCheck, Wrench, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ICON_STROKE } from "@/components/ds/variants";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";
import { textList, type ServiceDef, type ServiceId } from "./services-data";

const ICONS: Record<ServiceId, LucideIcon> = {
  consult: HelpCircle,
  build: Wrench,
  test: ShieldCheck,
  maintenance: Settings,
  sourcing: Inbox,
  upgrade: ArrowLeftRight
};

interface ServiceCardProps {
  service: ServiceDef;
  /** Store WhatsApp number (digits) and the general template; without a number the card has no button. */
  whatsApp: { number: string | null; template: string };
}

/** One service: title, price, what it is, its steps, and a WhatsApp button with a prefilled line. */
export function ServiceCard({ service, whatsApp }: ServiceCardProps) {
  const t = useTranslations(`services.items.${service.id}`);
  const ServiceIcon = ICONS[service.id];
  const text = [fillTemplate(whatsApp.template, {}), t("message")].filter(Boolean).join("\n");
  const steps = textList(t.raw("steps"));

  return (
    <article
      id={`service-${service.id}`}
      className="flex scroll-mt-24 flex-col gap-4 rounded-md border border-border bg-surface p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ServiceIcon className="size-5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <h2 className="font-display text-h3 text-text">{t("title")}</h2>
        </div>
        <Badge tone={service.tone === "accent" ? "brand" : "neutral"}>{t("price")}</Badge>
      </div>
      <p className="text-body text-text-2">{t("body")}</p>
      <ol className="flex flex-col gap-2 text-small text-text-2">
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-3 font-price text-caption font-bold text-text"
            >
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      {whatsApp.number ? (
        <Button href={whatsAppUrl(whatsApp.number, text)} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle} className="mt-auto self-start">
          {t("cta")}
        </Button>
      ) : null}
    </article>
  );
}
