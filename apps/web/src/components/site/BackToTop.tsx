"use client";

import { ArrowUp } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";

const SHOW_AFTER_PX = 560;

function subscribe(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

const isScrolled = () => window.scrollY > SHOW_AFTER_PX;
const isScrolledOnServer = () => false;

/** Compact scroll-to-top button at inline-end. */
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
      className="fixed bottom-16 end-4 z-30 inline-flex size-10 items-center justify-center rounded-sm border border-border-strong bg-surface text-text shadow-sm transition-colors duration-120 ease-standard hover:border-primary hover:text-link sm:bottom-14 lg:end-5"
    >
      <ArrowUp className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
    </button>
  );
}
