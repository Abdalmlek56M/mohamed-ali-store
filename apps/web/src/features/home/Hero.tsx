import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ButtonLink } from "@/components/ui/Button";
import { cardClass } from "@/components/ui/Card";
import { CaseIcon, ChevronStartIcon, CpuIcon, HelpIcon, SearchIcon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";

function PathTile({ href, icon, title, body }: { href: string; icon: ReactNode; title: string; body: string }) {
  return (
    <Link
      href={href}
      className={`${cardClass({ padding: "md", interactive: true, layout: "grid" })} h-full items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto]`}
    >
      <span className="flex size-10 items-center justify-center rounded-sm bg-panel-raised text-blue-text sm:col-span-2">{icon}</span>
      <b className="type-section-title">{title}</b>
      <span aria-hidden="true" className="flex text-muted ltr:-scale-x-100">
        <ChevronStartIcon size={18} />
      </span>
      <span className="text-sm text-muted sm:col-span-2">{body}</span>
    </Link>
  );
}

/** Temporary decoupling from deleted `Tilt` & `Atmosphere`; `Hero.tsx` is deleted completely in Phase 1. */
export function Hero() {
  const t = useTranslations("home.hero");

  return (
    <section className="border-b border-line">
      <div className="shell grid items-center gap-8 py-10 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <h1 className="m-0 type-page-title">
            {t("title")} <span className="text-blue-text">{t("titleAccent")}</span>
          </h1>
          <p className="m-0 max-w-[52ch] text-sm leading-7 text-muted">{t("subtitle")}</p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/products" variant="primary" icon={SearchIcon}>{t("browse")}</ButtonLink>
            <ButtonLink href="/builds" variant="secondary">{t("recommend")}</ButtonLink>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <PathTile href="/products" icon={<SearchIcon size={18} />} title={t("paths.part.title")} body={t("paths.part.body")} />
          <PathTile href="/builds" icon={<CaseIcon size={18} />} title={t("paths.build.title")} body={t("paths.build.body")} />
          <PathTile href="/builder" icon={<CpuIcon size={18} />} title={t("paths.builder.title")} body={t("paths.builder.body")} />
          <PathTile href="/services" icon={<HelpIcon size={18} />} title={t("paths.unsure.title")} body={t("paths.unsure.body")} />
        </div>
      </div>
    </section>
  );
}
