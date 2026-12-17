"use client";

import { Check, Heart, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { IconButton } from "@/components/ds/IconButton";
import { cx } from "@/components/ds/variants";
import { favouriteStore } from "@/features/favourites/favourite-store";

interface ProductIconActionsProps {
  code: string;
  name: string;
  /** Public URL of the page; shared, or copied where the browser has no share sheet. */
  url: string;
}

/** Save to the wishlist and share the page (the phone's share sheet, else the link is copied). */
export function ProductIconActions({ code, name, url }: ProductIconActionsProps) {
  const t = useTranslations("product");
  const td = useTranslations("ds");
  const saved = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot).includes(code);
  const [copied, setCopied] = useState(false);

  async function share() {
    const link = url || window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The share sheet was dismissed, or the clipboard is blocked: nothing to report.
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <IconButton
        icon={Heart}
        variant="outline"
        label={saved ? td("removeFromWishlist") : td("addToWishlist")}
        aria-pressed={saved}
        tooltipSide="bottom"
        tooltipAlign="end"
        onClick={() => {
          const nextSaved = !saved;
          void favouriteStore.toggle(code).then(
            () => window.dispatchEvent(new CustomEvent("mas:wishlist-toast", { detail: { added: nextSaved, name } })),
            () => undefined
          );
        }}
        className={cx(
          "rounded-xl border border-border bg-surface shadow-xs transition-[background-color,border-color,color,transform] duration-200 ease-standard hover:border-link/40 hover:bg-primary-soft/60 hover:text-link active:scale-90",
          saved && "border-link/40 bg-primary-soft !text-link [&_svg]:fill-current"
        )}
      />
      <IconButton
        icon={copied ? Check : Share2}
        variant="outline"
        label={copied ? t("linkCopied") : t("share")}
        tooltipSide="bottom"
        tooltipAlign="end"
        onClick={() => void share()}
        className="rounded-xl border border-border bg-surface shadow-xs transition-[background-color,border-color,color,transform] duration-200 ease-standard hover:border-link/40 hover:bg-primary-soft/60 hover:text-link active:scale-90"
      />
    </div>
  );
}
