import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { BrandLogo } from "./BrandLogo";
import { SocialIcon, type SocialLink } from "./SocialIcon";
import { BAR_CONTAINER, cx, ICON_STROKE } from "./variants";

export interface FooterColumn {
  title: string;
  links: { label: string; href: string }[];
}

export interface FooterContact {
  kind: "address" | "phone" | "whatsapp" | "email" | "hours";
  label: string;
  href?: string;
}

const CONTACT_ICONS = { address: MapPin, phone: Phone, whatsapp: MessageCircle, email: Mail, hours: Clock } as const;

/** The credit line is the same in both languages. */
const CREDIT_HREF = "https://www.facebook.com/3bdalmlekz";

interface FooterProps {
  logoHref: string;
  tagline: string;
  columns: FooterColumn[];
  contactTitle: string;
  contacts: FooterContact[];
  social?: SocialLink[];
  /** Payment marks (never listed in a sentence). */
  payments?: ReactNode;
  year: number;
  /** Anchor id (the top bar's "Visit our shop" link points here). */
  id?: string;
  className?: string;
}

const LINK = "rounded-xs transition-colors duration-120 ease-standard hover:text-cyan";

export function Footer({ logoHref, tagline, columns, contactTitle, contacts, social, payments, year, id, className }: FooterProps) {
  const t = useTranslations("ds");
  const topCols = 1 + (contacts.length > 0 ? 1 : 0) + (payments ? 1 : 0);
  const topGrid = topCols >= 3 ? "lg:grid-cols-3" : topCols === 2 ? "lg:grid-cols-2" : "lg:grid-cols-1";
  const navGrid = columns.length <= 2 ? "md:grid-cols-2" : columns.length === 3 ? "md:grid-cols-3" : "md:grid-cols-4";
  return (
    <footer id={id} className={cx("bg-bar text-body text-on-bar", className)}>
      <div className={cx(BAR_CONTAINER, "flex flex-col gap-10 py-12")}>
        <div className={cx("grid gap-8", topGrid)}>
          <div className="flex flex-col items-start gap-4">
            <Link href={logoHref} className="rounded-sm">
              <BrandLogo size="lg" />
            </Link>
            <p className="max-w-sm text-on-bar-2">{tagline}</p>
            {social?.length ? (
              <ul className="flex items-center gap-2">
                {social.map((link) => (
                  <li key={link.kind}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener"
                      aria-label={link.label}
                      className="inline-flex size-10 items-center justify-center rounded-sm border border-on-bar-2/30 transition-colors duration-120 ease-standard hover:border-cyan hover:text-cyan"
                    >
                      <SocialIcon kind={link.kind} className="size-5" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {contacts.length > 0 ? (
          <div className="flex flex-col gap-3">
            <h2 className="font-display text-h4 text-on-bar">{contactTitle}</h2>
            <ul className="flex flex-col gap-2.5 text-on-bar-2">
              {contacts.map((contact) => {
                const Icon = CONTACT_ICONS[contact.kind];
                const content = contact.kind === "phone" || contact.kind === "email" || contact.kind === "whatsapp" ? <span dir="ltr">{contact.label}</span> : contact.label;
                return (
                  <li key={contact.kind + contact.label} className="flex items-start gap-2.5">
                    <Icon className="mt-0.5 size-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    {contact.href ? (
                      <a href={contact.href} {...(contact.kind === "whatsapp" || contact.kind === "address" ? { target: "_blank", rel: "noopener" } : {})} className={LINK}>
                        {content}
                      </a>
                    ) : (
                      <span>{content}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          ) : null}

          {payments ? (
            <div className="flex flex-col gap-3">
              <h2 className="font-display text-h4 text-on-bar">{t("paymentMethods")}</h2>
              <div className="flex flex-wrap items-center gap-2">{payments}</div>
            </div>
          ) : null}
        </div>

        <div className={cx("grid grid-cols-2 gap-8 border-t border-on-bar-2/20 pt-10", navGrid)}>
          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title} className="flex flex-col gap-3">
              <h2 className="font-display text-h4 text-on-bar">{column.title}</h2>
              <ul className="flex flex-col gap-2 text-on-bar-2">
                {column.links.map((link) => (
                  <li key={link.href + link.label}>
                    <Link href={link.href} className={LINK}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>

      <div className="bg-bar-2 text-caption text-on-bar-2">
        <div className={cx(BAR_CONTAINER, "flex flex-wrap items-center justify-between gap-2 py-3")}>
          <p dir="ltr" className="text-start">{t("copyright", { year })}</p>
          <a href={CREDIT_HREF} target="_blank" rel="noopener" lang="en" dir="ltr" className={LINK}>
            {t("developedBy")}
          </a>
        </div>
      </div>
    </footer>
  );
}
