import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isCustomerWarrantyVisible } from "@/components/store/warranty-visibility-rules";
import { WarrantiesList } from "@/features/account/WarrantiesList";
import { accountMetadata, enterAccountPage, loadAccountContact, type AccountPageProps } from "@/features/account/account-page";
import { loadStorefront } from "@/lib/storefront";

export async function generateMetadata(props: AccountPageProps): Promise<Metadata> {
  const storefront = await loadStorefront();
  if (!isCustomerWarrantyVisible(storefront.warrantyEnabled)) return {};
  return accountMetadata(props, "warranties");
}

export default async function WarrantiesPage(props: AccountPageProps) {
  const storefront = await loadStorefront();
  if (!isCustomerWarrantyVisible(storefront.warrantyEnabled)) notFound();
  await enterAccountPage(props);
  const contact = await loadAccountContact();
  return <WarrantiesList whatsApp={{ number: contact.number, warrantyTemplate: contact.warrantyTemplate }} />;
}
