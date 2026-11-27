import { MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ds/Button";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";

interface AskUsBannerProps {
  /** Store WhatsApp number (digits); without one the banner is not shown. */
  number: string | null;
  template: string;
}

/** "No suitable build?": a block under the list that opens a WhatsApp chat with the store's message. */
export async function AskUsBanner({ number, template }: AskUsBannerProps) {
  const t = await getTranslations("builds.banner");
  if (!number) return null;
  const text = [fillTemplate(template, {}), t("message")].filter(Boolean).join("\n");

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-primary-soft p-5 md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="font-display text-h3 text-text">{t("title")}</h2>
        <p className="max-w-prose text-body text-text-2">{t("body")}</p>
      </div>
      <Button href={whatsAppUrl(number, text)} {...NEW_TAB} variant="whatsapp" size="lg" iconStart={MessageCircle} className="shrink-0">
        {t("cta")}
      </Button>
    </section>
  );
}
