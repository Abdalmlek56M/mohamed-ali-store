import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { SiteFrame } from "@/components/site/SiteFrame";
import { loadStorefrontPreviewLayout } from "@/lib/storefront";
import HomePage from "../(store)/page";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function StorePreview({ params }: { params: Promise<{ locale: string }> }) {
  const preview = await loadStorefrontPreviewLayout((await headers()).get("cookie") ?? undefined);
  if (!preview) notFound();
  return (
    <SiteFrame previewLayout={preview.layout}>
      <HomePage params={params} searchParams={Promise.resolve({ preview: "draft" })} />
    </SiteFrame>
  );
}
