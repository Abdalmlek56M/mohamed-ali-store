import { Clock, MapPin, MessageCircle, Phone, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SocialIcon, type SocialLink } from "@/components/ds/SocialIcon";
import { ICON_STROKE } from "@/components/ds/variants";
import { contactHref, displayPhone, findLink, NEW_TAB, Platform, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import type { StorefrontData } from "@/lib/storefront";

function Row({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-cyan" strokeWidth={ICON_STROKE} aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/** The shop on a navy band: address, phone, WhatsApp, hours, social links and the pickup note, all from the store settings. */
export async function ShopBand({ storefront }: { storefront: StorefrontData }) {
  const t = await getTranslations("home.shop");
  const ts = await getTranslations("site.social");
  const phone = findLink(storefront.contactLinks, Platform.Phone);
  const whatsApp = whatsAppNumber(storefront.contactLinks);
  const social: SocialLink[] = storefront.contactLinks.flatMap((link): SocialLink[] => {
    if (!link.showOnSite) return [];
    if (link.platform === Platform.Facebook) return [{ kind: "facebook", href: contactHref(link), label: ts("facebook") }];
    if (link.platform === Platform.Instagram) return [{ kind: "instagram", href: contactHref(link), label: ts("instagram") }];
    return [];
  });
  const { pickupAddress, pickupEnabled, whatsAppHours } = storefront;
  if (!pickupAddress && !phone && !whatsApp && !whatsAppHours && social.length === 0) return null;

  return (
    <section className="rounded-lg bg-bar p-6 text-on-bar md:p-10">
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-12">
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-h2">{t("title")}</h2>
          {pickupEnabled ? <p className="max-w-prose text-body text-on-bar-2">{t("pickup")}</p> : null}
        </div>
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-3 text-body">
            {pickupAddress ? <Row icon={MapPin}>{pickupAddress}</Row> : null}
            {phone ? (
              <Row icon={Phone}>
                <a href={contactHref(phone)} dir="ltr" className="font-price tabular-nums hover:underline">
                  {displayPhone(phone.value)}
                </a>
              </Row>
            ) : null}
            {whatsApp ? (
              <Row icon={MessageCircle}>
                <a href={whatsAppUrl(whatsApp)} {...NEW_TAB} className="hover:underline">
                  {t("whatsapp")}
                </a>
              </Row>
            ) : null}
            {whatsAppHours ? <Row icon={Clock}>{whatsAppHours}</Row> : null}
          </ul>
          {social.length > 0 ? (
            <ul className="flex gap-2">
              {social.map((link) => (
                <li key={link.kind}>
                  <a
                    href={link.href}
                    {...NEW_TAB}
                    aria-label={link.label}
                    className="inline-flex size-10 items-center justify-center rounded-sm border border-on-bar-2/30 text-on-bar transition-colors duration-120 ease-standard hover:bg-bar-2"
                  >
                    <SocialIcon kind={link.kind} className="size-5" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
