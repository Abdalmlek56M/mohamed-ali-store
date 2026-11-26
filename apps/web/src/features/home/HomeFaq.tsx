import { MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Accordion } from "@/components/ds/Accordion";
import { Button } from "@/components/ds/Button";
import type { FaqEntry } from "@/components/ui/FaqList";
import { NEW_TAB } from "@/lib/contact";

/** The general FAQs in an accordion, with a WhatsApp button when the store has a number. */
export async function HomeFaq({ entries, whatsAppHref }: { entries: FaqEntry[]; whatsAppHref: string | null }) {
  if (entries.length === 0) return null;
  const t = await getTranslations("home.faq");

  return (
    <section className="grid gap-6 lg:grid-cols-3 lg:gap-12">
      <div className="flex flex-col items-start gap-3">
        <h2 className="font-display text-h2 text-text">{t("title")}</h2>
        <p className="text-body text-text-2">{t("text")}</p>
        {whatsAppHref ? (
          <Button href={whatsAppHref} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle}>
            {t("ask")}
          </Button>
        ) : null}
      </div>
      <div className="lg:col-span-2">
        <Accordion
          name="home-faq"
          items={entries.map((entry) => ({ id: entry.id, title: entry.question, content: <p className="whitespace-pre-line">{entry.answer}</p> }))}
        />
      </div>
    </section>
  );
}
