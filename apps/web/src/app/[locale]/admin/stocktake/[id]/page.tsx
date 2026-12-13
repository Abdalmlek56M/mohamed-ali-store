import { StocktakeSessionScreen } from "@/features/admin/stocktake/StocktakeSessionScreen";

export default async function AdminStocktakeSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StocktakeSessionScreen id={id} />;
}
