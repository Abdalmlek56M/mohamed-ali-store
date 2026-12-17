import { Clock, MapPin, Phone } from "lucide-react";
import type { ReactNode } from "react";
import type { BarContact } from "./bar-types";
import { SocialIcon, type SocialLink } from "./SocialIcon";
import { BAR_CONTAINER, cx, ICON_STROKE } from "./variants";

interface TopBarProps {
  phone?: BarContact;
  whatsapp?: BarContact;
  /** Short label (e.g. "Visit our shop"); the full address goes in `addressTitle`. */
  address?: string;
  addressTitle?: string;
  addressHref?: string;
  hours?: string;
  social?: SocialLink[];
  /** Language and theme controls. */
  endSlot?: ReactNode;
  className?: string;
}

const ITEM = "inline-flex items-center gap-1.5 whitespace-nowrap";
const LINK = "rounded-full px-2 py-1 transition-colors duration-200 ease-standard hover:bg-white/10 hover:text-cyan";

/** Thin top bar: phone and WhatsApp, address and hours (md and up), social links, language and theme. */
export function TopBar({ phone, whatsapp, address, addressTitle, addressHref, hours, social, endSlot, className }: TopBarProps) {
  return (
    <div className={cx("bg-bar-2 text-[13px] font-medium text-on-bar", className)}>
      <div className={cx(BAR_CONTAINER, "flex h-10 items-center justify-between gap-4")}>
        <div className="flex min-w-0 items-center gap-5">
          {phone ? (
            <a href={phone.href} className={cx(ITEM, LINK)}>
              <Phone className="size-4 text-on-bar-2" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span dir="ltr">{phone.label}</span>
            </a>
          ) : null}
          {whatsapp ? (
            <a href={whatsapp.href} target="_blank" rel="noopener" className={cx(ITEM, LINK)}>
              <SocialIcon kind="whatsapp" className="size-4 text-on-bar-2" />
              <span dir="ltr">{whatsapp.label}</span>
            </a>
          ) : null}
          {address && addressHref ? (
            <a
              href={addressHref}
              title={addressTitle}
              {...(addressHref.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}
              className={cx(ITEM, LINK, "hidden lg:inline-flex")}
            >
              <MapPin className="size-4 text-on-bar-2" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {address}
            </a>
          ) : address ? (
            <span title={addressTitle} className={cx(ITEM, "hidden lg:inline-flex")}>
              <MapPin className="size-4 text-on-bar-2" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {address}
            </span>
          ) : null}
          {hours ? (
            <span className={cx(ITEM, "hidden xl:inline-flex")}>
              <Clock className="size-4 text-on-bar-2" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {hours}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-4">
          {social?.length ? (
            <ul className="hidden items-center gap-3 sm:flex">
              {social.map((link) => (
                <li key={link.kind}>
                  <a href={link.href} target="_blank" rel="noopener" aria-label={link.label} className={cx("inline-flex", LINK)}>
                    <SocialIcon kind={link.kind} className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          {endSlot}
        </div>
      </div>
    </div>
  );
}
