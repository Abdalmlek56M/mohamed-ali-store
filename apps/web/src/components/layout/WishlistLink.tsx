"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { CountBadge } from "@/components/ui/CountBadge";
import { HeartIcon } from "@/components/ui/icons";
import { favouriteStore } from "@/features/favourites/favourite-store";
import { Link } from "@/i18n/navigation";

/** Header wishlist icon with the number of saved items (local for guests, the account list when signed in). */
export function WishlistLink({ className = "" }: { className?: string }) {
  const t = useTranslations("header");
  const codes = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot);

  return (
    <Link
      href="/account/favourites"
      aria-label={t("wishlist")}
      className={`relative flex h-11 min-w-11 items-center justify-center rounded-sm text-fg no-underline transition-colors duration-150 hover:bg-panel-raised hover:text-blue-text ${className}`}
    >
      <HeartIcon size={22} />
      {codes.length > 0 ? <CountBadge key={codes.length}>{codes.length > 99 ? "99+" : codes.length}</CountBadge> : null}
    </Link>
  );
}
