import { CashierScreen } from "@/features/admin/cashier/CashierScreen";
import { loadShippingRates } from "@/features/checkout/load-shipping-rates";
import { loadStorefront } from "@/lib/storefront";

export default async function CashierPage() {
  const [storefront, rates] = await Promise.all([loadStorefront(), loadShippingRates()]);
  const governorates = (rates?.governorates ?? []).map(({ code, name }) => ({ code, name }));
  return <CashierScreen leadSources={storefront.checkout.leadSources} governorates={governorates} />;
}
