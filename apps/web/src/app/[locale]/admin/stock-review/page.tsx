import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StockReview } from "@/features/admin/inventory/StockReview";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.inventory.stockReview");
  return { title: t("title") };
}

export default function AdminStockReviewPage() {
  return <StockReview />;
}
