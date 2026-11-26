"use client";

import { Banknote, CreditCard, Languages, Moon, Sun, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Footer } from "@/components/ds/Footer";
import { MainHeader } from "@/components/ds/MainHeader";
import { MobileHeader } from "@/components/ds/MobileHeader";
import { NavBar } from "@/components/ds/NavBar";
import { TopBar } from "@/components/ds/TopBar";
import { setTheme, useTheme } from "@/components/layout/use-theme";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { demoBanners, demoCategories, demoFooterColumns, demoFooterContacts, demoNavLinks, DEMO_SOCIAL } from "./demo-data";
import { KitControls } from "./KitControls";
import { KitBlock, KitSection } from "./KitSection";

const BAR_BUTTON = "inline-flex items-center gap-1 rounded-xs transition-colors duration-120 ease-standard hover:text-cyan";

/** Language and theme links sized for the thin top bar. */
function TopBarControls() {
  const t = useTranslations("kit");
  const theme = useTheme();
  const locale = useLocale();
  const pathname = usePathname();
  const other: Locale = locale === "ar" ? "en" : "ar";
  const ThemeIcon = theme === "dark" ? Sun : Moon;
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className={BAR_BUTTON}>
        <ThemeIcon className="size-4" aria-hidden="true" />
        {theme === "dark" ? t("themeLight") : t("themeDark")}
      </button>
      <Link href={pathname} locale={other} hrefLang={other} lang={other} className={BAR_BUTTON}>
        <Languages className="size-4" aria-hidden="true" />
        {t("language")}
      </Link>
    </div>
  );
}

function PaymentMarks() {
  const t = useTranslations("kit");
  const marks = [
    { Icon: CreditCard, label: t("d.pay.card") },
    { Icon: Wallet, label: t("d.pay.wallet") },
    { Icon: Banknote, label: t("d.pay.cash") }
  ];
  return (
    <>
      {marks.map(({ Icon, label }) => (
        <span key={label} role="img" aria-label={label} className="inline-flex h-8 w-12 items-center justify-center rounded-xs border border-on-bar-2/30 text-on-bar-2">
          <Icon className="size-5" aria-hidden="true" />
        </span>
      ))}
    </>
  );
}

/** A desktop bar needs room; narrow screens scroll the frame sideways. */
function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <div className={className ?? "min-w-4xl"}>{children}</div>
    </div>
  );
}

export function KitBars() {
  const t = useTranslations("kit");
  const categories = demoCategories(t);
  const links = demoNavLinks(t);
  const banners = demoBanners(t);
  const featured = banners[0];
  const year = new Date().getFullYear();

  const topBar = (
    <TopBar
      phone={{ label: "+20 100 000 0000", href: "tel:+201000000000" }}
      whatsapp={{ label: "+20 100 000 0000", href: "https://wa.me/201000000000" }}
      address={t("d.address")}
      hours={t("d.hours")}
      social={DEMO_SOCIAL}
      endSlot={<TopBarControls />}
    />
  );
  const header = (compact?: boolean) => (
    <MainHeader
      logoHref="/"
      searchPlaceholder={t("s.searchPlaceholder")}
      searchCategories={categories.slice(0, 4).map((category) => ({ value: category.id, label: category.label }))}
      onSearch={(event) => event.preventDefault()}
      account={{ href: "/", label: t("d.account") }}
      wishlist={{ href: "/", label: t("s.wishlist"), count: 3 }}
      cart={{ href: "/", label: t("s.cart"), count: 2, total: 18900 }}
      compact={compact}
    />
  );
  const footer = (
    <Footer
      logoHref="/"
      tagline={t("d.tagline")}
      columns={demoFooterColumns(t)}
      contactTitle={t("d.footer.details")}
      contacts={demoFooterContacts(t)}
      social={DEMO_SOCIAL}
      payments={<PaymentMarks />}
      year={year}
    />
  );

  return (
    <KitSection id="bars" title={t("section.bars")}>
      <KitBlock title="TopBar">
        <Frame>{topBar}</Frame>
      </KitBlock>

      <KitBlock title="MainHeader" note={t("d.headerNote")}>
        <div className="flex flex-col gap-4">
          <Frame>{header(false)}</Frame>
          <Frame>{header(true)}</Frame>
        </div>
      </KitBlock>

      <KitBlock title="NavBar · MegaMenu" note={t("d.megaNote")}>
        <div className="min-h-112 overflow-x-auto rounded-md border border-border">
          <div className="min-w-4xl">
            <NavBar categories={categories} links={links} featured={featured} />
          </div>
        </div>
      </KitBlock>

      <KitBlock title="MobileHeader" note={t("d.mobileNote")}>
        <div className="mx-auto w-full max-w-sm overflow-hidden rounded-md border border-border">
          <MobileHeader
            logoHref="/"
            searchPlaceholder={t("s.searchPlaceholder")}
            onSearch={(event) => event.preventDefault()}
            cart={{ href: "/", label: t("s.cart"), count: 2 }}
            categories={categories}
            links={links}
            menuFooter={<KitControls />}
          />
          <div className="h-24 bg-bg" />
        </div>
      </KitBlock>

      <KitBlock title="Footer">
        <Frame>{footer}</Frame>
      </KitBlock>

      <KitBlock title={t("d.fullFrame")} note={t("d.fullFrameNote")}>
        <div className="overflow-x-auto rounded-lg border border-border">
          <div className="min-w-5xl">
            {topBar}
            {header()}
            <NavBar categories={categories} links={links} featured={featured} />
            <div className="flex h-56 items-center justify-center bg-bg text-body text-text-3">{t("d.pageContent")}</div>
            {footer}
          </div>
        </div>
      </KitBlock>
    </KitSection>
  );
}
