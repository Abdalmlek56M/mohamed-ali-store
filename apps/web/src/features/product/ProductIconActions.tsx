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
        onClick={() => void favouriteStore.toggle(code).catch(() => undefined)}
        className={cx(saved && "text-sale")}
      />
      <IconButton icon={copied ? Check : Share2} variant="outline" label={copied ? t("linkCopied") : t("share")} onClick={() => void share()} />
    </div>
  );
}
