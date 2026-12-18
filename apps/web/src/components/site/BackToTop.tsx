"use client";

import { ArrowUp } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { usePathname } from "@/i18n/navigation";

const SHOW_AFTER_PX = 560;

function subscribe(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

const isScrolled = () => window.scrollY > SHOW_AFTER_PX;
const isScrolledOnServer = () => false;

/** Compact scroll-to-top button at inline-end; lifts cleanly above the 2-tier mobile builder dock on /builder. */
export function BackToTop() {
  const t = useTranslations();
  const pathname = usePathname();
  const visible = useSyncExternalStore(subscribe, isScrolled, isScrolledOnServer);

  if (!visible) return null;

  const isBuilder = pathname === "/builder" || pathname.startsWith("/builder/");
  const scrollTop = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      aria-label={t("backToTop")}
      onClick={scrollTop}
      className={cx(
        "fixed end-4 z-30 inline-flex size-10 items-center justify-center rounded-xl border border-border-strong bg-surface/95 text-text shadow-md backdrop-blur-xs transition-colors duration-150 ease-standard hover:border-primary hover:text-link lg:end-5",
        isBuilder ? "bottom-32 lg:bottom-14" : "bottom-16 sm:bottom-14"
      )}
    >
      <ArrowUp className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
    </button>
  );
}
