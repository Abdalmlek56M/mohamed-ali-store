"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CloseIcon, DocumentIcon, ShieldIcon, WhatsAppIcon } from "@/components/ui/icons";
import { Link, usePathname } from "@/i18n/navigation";
import { Platform, contactLinkProps, distinctPhone } from "@/lib/contact";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import type { ContactLink } from "@/lib/storefront";
import { PlatformIcon } from "./PlatformIcon";

const itemClass = "flex min-h-11 items-center gap-2.5 rounded-sm px-2.5 text-sm font-medium text-fg transition-colors hover:bg-panel-raised";

type SocialPlatform = "WhatsApp" | "Telegram" | "Facebook" | "Instagram" | "TikTok" | "YouTube";

/**
 * Floating WhatsApp / contact button:
 * Desktop ONLY (`hidden md:flex`), with zero infinite pulse animation (owner + `brief.md §4`: "Nothing loops").
 */
export function FloatingContact({ links }: { links: ContactLink[] }) {
  const t = useTranslations("floatingContact");
  const tf = useTranslations("footer.platforms");
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [shownOn, setShownOn] = useState(pathname);
  if (shownOn !== pathname) {
    setShownOn(pathname);
    setOpen(false);
  }
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(ref, open, close);

  if (links.length === 0) return null;

  const phone = distinctPhone(links);
  const shown = links.filter((link) => link.platform !== Platform.Phone || link === phone);
  const label = (platform: string) => (platform === Platform.Phone ? t("call") : tf(platform as SocialPlatform));

  return (
    <div ref={ref} className="floating-lift floating-contact fixed bottom-6 end-6 z-30 hidden flex-col items-end gap-2.5 md:flex">
      {open ? (
        <div id="floating-contact-menu" className="pop-up flex w-[220px] flex-col gap-1 rounded-md border border-line-strong bg-panel p-2">
          {shown.map((link) => (
            <a key={link.platform} {...contactLinkProps(link)} className={itemClass} onClick={close}>
              <PlatformIcon platform={link.platform} size={18} />
              {label(link.platform)}
            </a>
          ))}
          <Link href="/warranty" className={itemClass} onClick={close}>
            <ShieldIcon size={18} />
            {t("warranty")}
          </Link>
          <Link href="/faq" className={itemClass} onClick={close}>
            <DocumentIcon size={18} />
            {t("faq")}
          </Link>
        </div>
      ) : null}
      <button
        type="button"
        aria-label={t("label")}
        aria-expanded={open}
        aria-controls="floating-contact-menu"
        onClick={() => setOpen((value) => !value)}
        className="press flex size-13 items-center justify-center rounded-md border border-whatsapp bg-whatsapp text-white transition-transform duration-150 hover:-translate-y-0.5"
      >
        {open ? <CloseIcon size={22} /> : <WhatsAppIcon size={26} />}
      </button>
    </div>
  );
}
