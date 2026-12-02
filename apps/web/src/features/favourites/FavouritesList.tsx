"use client";

import { Heart } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { unwrap } from "@mas/api-client";
import { Button } from "@/components/ds/Button";
import { ListEmpty, LoadBoundary } from "@/features/account/LoadBoundary";
import { PageHeader } from "@/features/account/PageHeader";
import { BuildCard } from "@/features/builds/BuildCard";
import { StoreProductCard } from "@/features/catalog/StoreProductCard";
import { toItemCard, type CardContext } from "@/features/catalog/item-card-rules";
import { CommunityBuildCard } from "@/features/community/CommunityBuildCard";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { useLoad } from "@/lib/hooks/use-load";
import { favouriteStore } from "./favourite-store";

const fetchFavourites = () => required(unwrap(browserApi().GET("/api/v1/account/favourites")));

/** `next/image` sizes of a card inside the account frame: 2 / 3 / 4 columns. */
const CARD_SIZES = "(min-width: 1280px) 20vw, (min-width: 768px) 30vw, 50vw";
const BUILD_SIZES = "(min-width: 1280px) 30vw, (min-width: 640px) 45vw, 100vw";

/** "Favourites": the account's hearted items and builds still on sale; un-hearting one takes it off the page at once. */
export function FavouritesList({ cardContext, warrantyVisible, sharedBuildsVisible }: { cardContext: CardContext; warrantyVisible: boolean; sharedBuildsVisible: boolean }) {
  const t = useTranslations("favourites");
  const { state, reload } = useLoad(fetchFavourites);
  const saved = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} />
      <LoadBoundary state={state} reload={reload}>
        {(list) => {
          const items = list.items.filter((item) => saved.includes(item.code)).flatMap((item) => toItemCard(item, cardContext) ?? []);
          const builds = list.builds.filter((build) => saved.includes(build.code));
          const shared = sharedBuildsVisible ? list.sharedBuilds : [];
          if (items.length === 0 && builds.length === 0 && shared.length === 0) {
            return <ListEmpty icon={Heart} message={t("empty")} action={<Button href="/products" variant="outline">{t("browse")}</Button>} />;
          }
          return (
            <div className="flex flex-col gap-8">
              {items.length > 0 ? (
                <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
                  {items.map((model) => (
                    <li key={model.code} className="flex">
                      <StoreProductCard model={model} sizes={CARD_SIZES} />
                    </li>
                  ))}
                </ul>
              ) : null}
              {builds.length > 0 ? (
                <section aria-labelledby="favourite-builds" className="flex flex-col gap-3">
                  <h3 id="favourite-builds" className="font-display text-h3 text-text">{t("buildsTitle")}</h3>
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {builds.map((build) => (
                      <li key={build.code} className="flex">
                        <BuildCard build={build} warrantyVisible={warrantyVisible} sizes={BUILD_SIZES} className="w-full" />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {shared.length > 0 ? (
                <section aria-labelledby="favourite-shared" className="flex flex-col gap-3">
                  <h3 id="favourite-shared" className="font-display text-h3 text-text">{t("sharedTitle")}</h3>
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {shared.map((build) => (
                      <li key={build.token} className="flex">
                        <CommunityBuildCard build={build} />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          );
        }}
      </LoadBoundary>
    </div>
  );
}
