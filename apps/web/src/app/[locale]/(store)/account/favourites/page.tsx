import type { Metadata } from "next";
import { accountMetadata, enterAccountPage, type AccountPageProps } from "@/features/account/account-page";
import { isCustomerWarrantyVisible } from "@/components/store/warranty-visibility-rules";
import { loadStorefront } from "@/lib/storefront";
import { FavouritesList } from "@/features/favourites/FavouritesList";

export function generateMetadata(props: AccountPageProps): Promise<Metadata> {
  return accountMetadata(props, "favourites");
}

export default async function FavouritesPage(props: AccountPageProps) {
  await enterAccountPage(props);
  const storefront = await loadStorefront();
  return <FavouritesList warrantyVisible={isCustomerWarrantyVisible(storefront.warrantyEnabled)} sharedBuildsVisible={storefront.buildSharingEnabled} />;
}
