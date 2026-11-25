"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpIcon } from "@/components/ui/icons";

const SHOW_AFTER_PX = 480;

function subscribe(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

const isScrolled = () => window.scrollY > SHOW_AFTER_PX;
const isScrolledOnServer = () => false;

/** Outlined scroll-to-top button; clears the mobile BottomTabBar (`bottom-18` on phone, `bottom-6` on desktop). */
export function BackToTop() {
  const t = useTranslations();
  const visible = useSyncExternalStore(subscribe, isScrolled, isScrolledOnServer);

  if (!visible) return null;

  const scrollTop = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      aria-label={t("backToTop")}
      onClick={scrollTop}
      className="back-to-top press floating-lift fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] end-4 z-30 flex size-11 items-center justify-center rounded-sm border border-line-strong bg-panel text-fg transition-colors hover:border-blue hover:text-blue-text md:bottom-6 md:end-auto md:start-6"
    >
      <ArrowUpIcon />
    </button>
  );
}
