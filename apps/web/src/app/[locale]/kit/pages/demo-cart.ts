import type { CartLine, PriceOption } from "@/features/cart/cart-rules";
import type { DemoItem } from "./demo-data";

/** Cart line of a demo item (the approval pages add demo items to the real cart, so the mini cart can be seen working). */
export function itemCartLine(item: DemoItem, priceOption: PriceOption = "Alone", unitPrice: number = item.price, quantity = 1): CartLine {
  return {
    kind: "Item",
    code: priceOption === "Alone" ? item.slug : `${item.slug}-${priceOption}`,
    modelName: item.name,
    condition: item.condition,
    warrantyLabel: null,
    thumbnailStorageKey: null,
    priceOption,
    unitPrice,
    quantity,
    maxQuantity: Math.max(1, item.stockCount)
  };
}

/** Cart line of a demo bundle or ready build (always priced as a build). */
export function buildCartLine(code: string, modelName: string, unitPrice: number, maxQuantity: number): CartLine {
  return {
    kind: "Build",
    code,
    modelName,
    condition: null,
    warrantyLabel: null,
    thumbnailStorageKey: null,
    priceOption: "InBuild",
    unitPrice,
    quantity: 1,
    maxQuantity
  };
}
