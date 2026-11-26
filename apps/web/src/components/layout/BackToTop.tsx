"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpIcon } from "@/components/ui/icons";

const SHOW_AFTER_PX = 560;

function subscribe(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

const isScrolled = () => window.scrollY > SHOW_AFTER_PX;
const isScrolledOnServer = () => false;

/** Compact scroll-to-top button at inline-end above the mobile tab bar. */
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
      className="back-to-top fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] end-4 z-30 flex size-10 items-center justify-center rounded-sm border border-line-strong bg-panel text-fg transition-colors duration-150 hover:border-blue hover:text-blue-text lg:bottom-5 lg:end-5"
    >
      <ArrowUpIcon size={18} />
    </button>
  );
}
