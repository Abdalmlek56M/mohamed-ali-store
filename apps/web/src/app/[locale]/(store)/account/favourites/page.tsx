import type { Metadata } from "next";
import { accountMetadata, enterAccountPage, type AccountPageProps } from "@/features/account/account-page";
import type { CardContext } from "@/features/catalog/item-card-rules";
import { FavouritesList } from "@/features/favourites/FavouritesList";
import { loadStorefront } from "@/lib/storefront";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";

export function generateMetadata(props: AccountPageProps): Promise<Metadata> {
  return accountMetadata(props, "favourites");
}

export default async function FavouritesPage(props: AccountPageProps) {
  await enterAccountPage(props);
  const storefront = await loadStorefront();
  const cardContext: CardContext = {
    tree: storefront.categoryTree,
    brandNames: Object.fromEntries(storefront.brands.map((entry) => [entry.id, entry.name])),
    warrantyEnabled: storefront.warrantyEnabled
  };
  return <FavouritesList cardContext={cardContext} warrantyVisible={isCustomerWarrantyVisible(storefront.warrantyEnabled)} sharedBuildsVisible={storefront.buildSharingEnabled} />;
}
