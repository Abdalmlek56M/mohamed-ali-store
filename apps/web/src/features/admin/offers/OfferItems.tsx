"use client";

import { Boxes, Cpu, Package, Percent, Plus, Tag, Trash2 } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/features/admin/kit/TextField";
import { latinNumber } from "@/lib/digits";
import { formatEgp } from "@/lib/format";
import { DataTable, type Column } from "../kit/DataTable";
import {
  addOfferAssembly,
  addOfferItem,
  addOfferStockItem,
  applyBulkDiscount,
  filterAssemblies,
  filterProducts,
  filterStockItems,
  itemDiscount,
  removeOfferItem,
  stockItemOfferBasePrice,
  updateOfferItemDiscount,
  type OfferDiscountType,
  type OfferItemForm,
  type OfferItemKind
} from "./offer-rules";
import type { OfferAssembly, OfferStockItem, ProductSummary } from "./offers-api";

type PickerTab = OfferItemKind;

/**
 * Upgraded Offer Items picker & discount editor:
 * - Target Stock Items (MA-xxxx), Ready Builds (BLD-xx), AND Catalog Products.
 * - Per-item Discount Mode: Fixed Offer Price / Fixed EGP Off / Percentage (%).
 * - One-click Bulk Discount bar to apply a uniform % or EGP reduction across all items.
 */
export function OfferItems({ items, products, stockItems = [], assemblies = [], onChange, onReload }: {
  items: readonly OfferItemForm[];
  products: readonly ProductSummary[];
  stockItems?: readonly OfferStockItem[];
  assemblies?: readonly OfferAssembly[];
  onChange: (items: OfferItemForm[]) => void;
  onReload: () => void;
}) {
  const t = useTranslations("admin.offers.items");
  const locale = useLocale();
  const isAr = locale === "ar";
  const [tab, setTab] = useState<PickerTab>(stockItems.length > 0 ? "StockItem" : assemblies.length > 0 ? "Assembly" : "Product");
  const [search, setSearch] = useState("");
  const [bulkType, setBulkType] = useState<"Percent" | "FixedAmount">("Percent");
  const [bulkVal, setBulkVal] = useState("");

  const chosen = items.map((item) => item.productId);
  const stockMatches = tab === "StockItem" ? filterStockItems(stockItems, search, chosen) : [];
  const buildMatches = tab === "Assembly" ? filterAssemblies(assemblies, search, chosen) : [];
  const productMatches = tab === "Product" ? filterProducts(products, search, chosen) : [];

  function changeItem(productId: string, dType: OfferDiscountType, value: string) {
    onChange(items.map((item) => item.productId === productId ? updateOfferItemDiscount(item, dType, value) : item));
  }

  function handleBulkApply() {
    if (!bulkVal.trim() || items.length === 0) return;
    onChange(applyBulkDiscount(items, bulkType, bulkVal));
  }

  const kindLabel = (kind?: OfferItemKind) => {
    if (kind === "Assembly") return isAr ? "تجميعة جاهزة" : "Ready Build";
    if (kind === "StockItem") return isAr ? "قطعة مخزون" : "Stock Item";
    return isAr ? "منتج" : "Product";
  };

  const columns: Column<OfferItemForm>[] = [
    {
      key: "product",
      header: t("product"),
      cell: (item) => (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <b dir="auto" className="max-w-52 truncate [unicode-bidi:isolate]">{item.name}</b>
            <Badge tone={item.itemKind === "Assembly" ? "brand" : "neutral"}>{kindLabel(item.itemKind)}</Badge>
          </span>
          <span dir="ltr" className="font-mono text-xs text-text-3">{item.sku}</span>
        </span>
      )
    },
    {
      key: "base",
      header: t("basePrice"),
      align: "end",
      cell: (item) => <span className="whitespace-nowrap font-price text-small">{formatEgp(item.basePrice, locale)}</span>
    },
    {
      key: "mode",
      header: isAr ? "نوع الخصم" : "Discount Mode",
      cell: (item) => {
        const dType = item.discountType ?? "FixedPrice";
        return (
          <select
            aria-label={isAr ? "نوع الخصم" : "Discount Mode"}
            value={dType}
            onChange={(event) => {
              const nextType = event.target.value as OfferDiscountType;
              const seed = nextType === "Percent"
                ? String(Math.max(1, Math.round(itemDiscount(item.basePrice, Number(item.offerPrice) || item.basePrice * 0.9))))
                : nextType === "FixedAmount"
                  ? String(Math.max(1, Math.round(item.basePrice - (Number(item.offerPrice) || item.basePrice * 0.9))))
                  : item.offerPrice;
              changeItem(item.productId, nextType, seed);
            }}
            className="h-9 rounded-sm border border-border-strong bg-surface px-2 text-small text-text"
          >
            <option value="Percent">{isAr ? "نسبة مئوية (%)" : "Percent (%)"}</option>
            <option value="FixedAmount">{isAr ? "مبلغ خصم (ج.م)" : "Amount Off (EGP)"}</option>
            <option value="FixedPrice">{isAr ? "سعر عرض ثابت" : "Fixed Price"}</option>
          </select>
        );
      }
    },
    {
      key: "value",
      header: isAr ? "القيمة / السعر" : "Value / Price",
      align: "end",
      cell: (item) => {
        const dType = item.discountType ?? "FixedPrice";
        const val = dType === "FixedPrice" ? item.offerPrice : (item.discountValue ?? "");
        return (
          <div className="flex flex-col items-end gap-0.5">
            <input
              aria-label={t("offerPrice")}
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={val}
              onChange={(event) => changeItem(item.productId, dType, latinNumber(event.target.value))}
              className="h-9 w-24 rounded-sm border border-border-strong bg-surface px-2 font-price text-small text-text"
            />
            {dType !== "FixedPrice" && Number(item.offerPrice) > 0 ? (
              <span className="font-price text-caption font-semibold text-success">
                → {formatEgp(Number(item.offerPrice), locale)}
              </span>
            ) : null}
          </div>
        );
      }
    },
    {
      key: "discount",
      header: t("discount"),
      align: "end",
      cell: (item) => {
        const value = Number(item.offerPrice);
        if (!Number.isFinite(value) || value <= 0 || value >= item.basePrice) {
          return <span className="text-caption font-bold text-danger">{t("invalid")}</span>;
        }
        const saved = Math.round((item.basePrice - value) * 100) / 100;
        return (
          <span className="flex flex-col items-end whitespace-nowrap">
            <b className="font-price text-small text-success">-{itemDiscount(item.basePrice, value)}%</b>
            <span className="font-price text-caption text-text-3">-{formatEgp(saved, locale)}</span>
          </span>
        );
      }
    },
    {
      key: "remove",
      header: "",
      cell: (item) => (
        <Button size="sm" variant="ghost" iconStart={Trash2} onClick={() => onChange(removeOfferItem(items, item.productId))}>
          {t("remove")}
        </Button>
      )
    }
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* Target Kind Picker Tabs */}
      <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
        <div role="tablist" className="flex flex-wrap gap-1.5">
          {(
            [
              { key: "StockItem", icon: Boxes, label: isAr ? `قطع المخزون (${stockItems.length})` : `Stock Items (${stockItems.length})` },
              { key: "Assembly", icon: Cpu, label: isAr ? `التجميعات الجاهزة (${assemblies.length})` : `Ready Builds (${assemblies.length})` },
              { key: "Product", icon: Package, label: isAr ? `الكتالوج (${products.length})` : `Catalog (${products.length})` }
            ] as const
          ).map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => { setTab(key); setSearch(""); }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-sm px-3 text-small font-semibold transition-colors ${
                tab === key ? "bg-primary text-on-primary" : "border border-border bg-surface text-text-2 hover:bg-surface-3"
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <TextField label={t("search")} name="productSearch" value={search} onChange={setSearch} placeholder={t("searchPlaceholder")} />

        {tab === "StockItem" && stockMatches.length > 0 ? (
          <ul className="m-0 flex max-h-52 list-none flex-col gap-1 overflow-y-auto rounded-sm border border-border bg-surface p-2">
            {stockMatches.map((stock) => (
              <li key={stock.id} className="flex flex-wrap items-center gap-2 rounded-xs px-1.5 py-1 text-small hover:bg-surface-2">
                <button type="button" onClick={() => onChange(addOfferStockItem(items, stock))} className="min-w-0 flex-1 text-start font-semibold hover:text-link">
                  <span dir="auto" className="[unicode-bidi:isolate]">{stock.modelName}</span>{" "}
                  <span dir="ltr" className="font-mono text-caption text-text-3">{stock.code}</span>
                </button>
                <span className="whitespace-nowrap font-price text-caption text-text-2">{formatEgp(stockItemOfferBasePrice(stock), locale)}</span>
                <Button size="sm" variant="primary" iconStart={Plus} onClick={() => onChange(addOfferStockItem(items, stock))}>{t("add")}</Button>
              </li>
            ))}
          </ul>
        ) : null}

        {tab === "Assembly" && buildMatches.length > 0 ? (
          <ul className="m-0 flex max-h-52 list-none flex-col gap-1 overflow-y-auto rounded-sm border border-border bg-surface p-2">
            {buildMatches.map((build) => (
              <li key={build.id} className="flex flex-wrap items-center gap-2 rounded-xs px-1.5 py-1 text-small hover:bg-surface-2">
                <button type="button" onClick={() => onChange(addOfferAssembly(items, build))} className="min-w-0 flex-1 text-start font-semibold hover:text-link">
                  <span dir="auto" className="[unicode-bidi:isolate]">{build.publicTitleAr || build.publicTitleEn || build.name}</span>{" "}
                  <span dir="ltr" className="font-mono text-caption text-text-3">{build.code}</span>
                </button>
                <span className="whitespace-nowrap font-price text-caption text-text-2">{formatEgp(build.salePrice, locale)}</span>
                <Button size="sm" variant="primary" iconStart={Plus} onClick={() => onChange(addOfferAssembly(items, build))}>{t("add")}</Button>
              </li>
            ))}
          </ul>
        ) : null}

        {tab === "Product" && productMatches.length > 0 ? (
          <ul className="m-0 flex max-h-52 list-none flex-col gap-1 overflow-y-auto rounded-sm border border-border bg-surface p-2">
            {productMatches.map((product) => (
              <li key={product.id} className="flex flex-wrap items-center gap-2 rounded-xs px-1.5 py-1 text-small hover:bg-surface-2">
                <button type="button" onClick={() => onChange(addOfferItem(items, product))} className="min-w-0 flex-1 text-start font-semibold hover:text-link">
                  <span dir="auto" className="[unicode-bidi:isolate]">{product.name}</span>{" "}
                  <span dir="ltr" className="font-mono text-caption text-text-3">{product.sku}</span>
                </button>
                <span className="whitespace-nowrap font-price text-caption text-text-2">{formatEgp(product.basePrice, locale)}</span>
                <Button size="sm" variant="primary" iconStart={Plus} onClick={() => onChange(addOfferItem(items, product))}>{t("add")}</Button>
              </li>
            ))}
          </ul>
        ) : null}

        {search.trim() !== "" && stockMatches.length === 0 && buildMatches.length === 0 && productMatches.length === 0 ? (
          <p className="m-0 text-caption text-text-3">{t("noMatches")}</p>
        ) : null}
      </div>

      {/* Bulk Discount Bar when items exist */}
      {items.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-small">
          <span className="inline-flex items-center gap-1 font-semibold text-text">
            <Tag className="size-3.5 text-link" aria-hidden="true" />
            {isAr ? "تطبيق خصم جماعي:" : "Bulk discount:"}
          </span>
          <select
            aria-label={isAr ? "نوع الخصم الجماعي" : "Bulk discount type"}
            value={bulkType}
            onChange={(event) => setBulkType(event.target.value as "Percent" | "FixedAmount")}
            className="h-8 rounded-sm border border-border-strong bg-surface px-2 text-small text-text"
          >
            <option value="Percent">{isAr ? "نسبة (%)" : "Percent (%)"}</option>
            <option value="FixedAmount">{isAr ? "مبلغ ثابت (ج.م)" : "Fixed EGP off"}</option>
          </select>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            placeholder={bulkType === "Percent" ? "10" : "500"}
            value={bulkVal}
            onChange={(event) => setBulkVal(latinNumber(event.target.value))}
            className="h-8 w-24 rounded-sm border border-border-strong bg-surface px-2 font-price text-small text-text"
          />
          <Button type="button" size="sm" variant="outline" iconStart={Percent} disabled={!bulkVal.trim()} onClick={handleBulkApply}>
            {isAr ? "تطبيق على الكل" : "Apply to all"}
          </Button>
        </div>
      ) : null}

      <DataTable label={t("title")} columns={columns} state={{ status: "ready", data: items }} onRetry={onReload} rowKey={(item) => item.productId} empty={t("empty")} />
    </div>
  );
}
