import type { ProductCardData } from "../../components/ds/ProductCard.tsx";
import { categoryById, effectiveSpecs, type CategoryNode } from "../../lib/categories.ts";
import { parseCondition } from "../../lib/condition.ts";
import { mediaUrl } from "../../lib/media.ts";
import { itemLine, type CartLine } from "../cart/cart-rules.ts";
import { tierText, defaultOption, isBuildOnly, offeredOptions, type Prices } from "../product/price-options.ts";
import { comparisonData, unitQuote } from "../product/comparison-rules.ts";
import { cardSpecs } from "../product/spec-rows.ts";

/** The part of a store item card (`StoreItemCard`) the adapter reads. */
export interface CardItem {
  code: string;
  slug: string;
  modelName: string;
  condition: string;
  categoryId: string | null;
  prices: Prices;
  available: number;
  thumbnailStorageKey: string | null;
  warrantyLabel: string | null;
  priceOptions: readonly string[];
  priceLabels?: CategoryNode["priceLabels"];
  specs: Readonly<Record<string, string>>;
  brandId?: string | null;
  offerPrice?: number | null;
  offerEndsAtUtc?: string | null;
}

export interface CardContext {
  tree: CategoryNode[];
  brandNames: Readonly<Record<string, string>>;
  /** Customer-side warranty switch: while off, the warranty label does not even travel into the cart line. */
  warrantyEnabled: boolean;
  locale?: string;
}

/** What the card's one button does: the same three outcomes as the catalog card's action. */
export type CardAction =
  | { kind: "cart"; line: CartLine }
  | { kind: "notify"; itemCode: string; modelName: string }
  | { kind: "build"; href: string };

/** A card for the design system plus the behaviour behind its button. */
export interface ItemCardModel {
  card: ProductCardData;
  action: CardAction;
  /** Item code for the wishlist; never shown to customers. */
  code: string;
}

/** From this many units or fewer a NEW item's stock line says "Only N left" (a used part is always one piece, so never). */
export const LOW_STOCK_MAX = 2;
const SPEC_SEPARATOR = " · ";

function stockOf(available: number, used: boolean): Pick<ProductCardData, "stock" | "stockCount"> {
  if (available <= 0) return { stock: "out" };
  return !used && available <= LOW_STOCK_MAX ? { stock: "low", stockCount: available } : { stock: "in" };
}

/**
 * Maps a store item to a design-system product card. The price, the price option and the button follow the catalog card:
 * the default offered option, "notify me" when sold out, the builder for a part sold only inside a build. An item with an
 * unknown condition cannot be added to the cart, so it gets no card (null). The card carries no warranty text, no code
 * and no grade; the cart line keeps the warranty label only while the warranty switch is on.
 */
export function toItemCard(item: CardItem, context: CardContext): ItemCardModel | null {
  const condition = parseCondition(item.condition);
  if (!condition) return null;
  const offered = offeredOptions(item.priceOptions);
  const option = defaultOption(offered);
  const { price, previousPrice } = unitQuote(item, option);
  const soldOut = item.available <= 0;
  const buildOnly = isBuildOnly(offered);
  const builderHref = `/builder?parts=${encodeURIComponent(item.code)}`;
  const spec = item.categoryId
    ? cardSpecs({ ...item.specs }, effectiveSpecs(context.tree, item.categoryId, context.locale), 2, context.locale).map((row) => row.value).join(SPEC_SEPARATOR)
    : "";
  const brand = item.brandId ? context.brandNames[item.brandId] : undefined;

  const card: ProductCardData = {
    id: item.slug,
    priceLabel: tierText(item.priceLabels, option, context.locale ?? "en") ?? undefined,
    name: item.modelName,
    href: `/p/${item.slug}`,
    ...(item.thumbnailStorageKey ? { imageSrc: mediaUrl(item.thumbnailStorageKey) } : {}),
    ...(brand ? { brand } : {}),
    ...(spec ? { spec } : {}),
    price,
    previousPrice,
    comparison: comparisonData(item, item.categoryId ? categoryById(context.tree, item.categoryId)?.slug : undefined, brand),
    condition: condition === "New" ? "new" : "used",
    ...stockOf(item.available, item.condition === "Used")
  };

  const action: CardAction = soldOut
    ? { kind: "notify", itemCode: item.code, modelName: item.modelName }
    : buildOnly
      ? { kind: "build", href: builderHref }
      : { kind: "cart", line: itemLine({ ...item, condition, warrantyLabel: context.warrantyEnabled ? item.warrantyLabel : null }, option, price) };
  return { card, action, code: item.code };
}
