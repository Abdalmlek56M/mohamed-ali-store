import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BuildsList } from "@/features/account/BuildsList";
import { accountMetadata, enterAccountPage, type AccountPageProps } from "@/features/account/account-page";
import { loadStorefront } from "@/lib/storefront";

export async function generateMetadata(props: AccountPageProps): Promise<Metadata> {
  if (!(await loadStorefront()).buildSharingEnabled) return {};
  return accountMetadata(props, "builds");
}

export default async function BuildsPage(props: AccountPageProps) {
  await enterAccountPage(props);
  // Build sharing is switched off in settings (default): customers have no saved builds.
  if (!(await loadStorefront()).buildSharingEnabled) notFound();
  return <BuildsList />;
}
