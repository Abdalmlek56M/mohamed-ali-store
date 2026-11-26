import { useTranslations } from "next-intl";
import { ClockIcon, MapPinIcon, PhoneIcon, WhatsAppIcon } from "@/components/ui/icons";
import { contactLinkProps, displayPhone } from "@/lib/contact";
import { LocaleSwitch } from "./LocaleSwitch";
import { PlatformIcon } from "./PlatformIcon";
import type { ShopContacts } from "./shop-contacts";
import { ThemeToggle } from "./ThemeToggle";

const FACT = "inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-muted";
const FACT_LINK = `${FACT} no-underline transition-colors duration-150 hover:text-fg`;

/**
 * Top bar of the desktop header (`brief.md §4`): thin and darker than the main header. Phone / WhatsApp, address, hours and
 * the social icons come from settings; language and theme sit at the end.
 */
export function TopBar({ contacts, englishEnabled }: { contacts: ShopContacts; englishEnabled: boolean }) {
  const t = useTranslations("header");
  const tf = useTranslations("footer");
  const { whatsApp, phone, social, address, hours } = contacts;

  return (
    <div className="hidden border-b border-line bg-canvas lg:block">
      <div className="shell flex h-10 items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-x-5 overflow-hidden">
          {whatsApp ? (
            <a {...contactLinkProps(whatsApp)} className={`${FACT_LINK} shrink-0`}>
              <span aria-hidden="true" className="text-whatsapp"><WhatsAppIcon size={15} /></span>
              <span dir="ltr" className="price-num font-bold text-fg">{displayPhone(whatsApp.value)}</span>
            </a>
          ) : null}
          {phone ? (
            <a {...contactLinkProps(phone)} className={`${FACT_LINK} shrink-0`}>
              <span aria-hidden="true" className="text-blue-text"><PhoneIcon size={14} /></span>
              <span dir="ltr" className="price-num font-bold text-fg">{displayPhone(phone.value)}</span>
            </a>
          ) : null}
          {address ? (
            <span className={`${FACT} hidden xl:inline-flex`}>
              <span aria-hidden="true" className="text-blue-text"><MapPinIcon size={14} /></span>
              <span className="max-w-[26rem] truncate">{address}</span>
            </span>
          ) : null}
          {hours ? (
            <span className={`${FACT} shrink-0`}>
              <span aria-hidden="true" className="text-blue-text"><ClockIcon size={14} /></span>
              <span>{hours}</span>
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {social.length > 0 ? (
            <ul aria-label={t("social")} className="m-0 flex list-none items-center gap-0.5 p-0">
              {social.map((link) => (
                <li key={link.platform}>
                  <a
                    {...contactLinkProps(link)}
                    aria-label={tf(`platforms.${link.platform as "Facebook"}`)}
                    className="flex size-8 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-panel-raised hover:text-blue-text"
                  >
                    <PlatformIcon platform={link.platform} size={16} />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-line-strong" />
          <ThemeToggle className="!h-8" />
          {englishEnabled ? <LocaleSwitch className="!h-8" /> : null}
        </div>
      </div>
    </div>
  );
}
