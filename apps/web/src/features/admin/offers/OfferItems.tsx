"use client";

import { Percent, Tag, Trash2 } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { latinNumber } from "@/lib/digits";
import { formatEgp } from "@/lib/format";
import { DataTable, type Column } from "../kit/DataTable";
import {
  applyBulkDiscount,
  itemDiscount,
  removeOfferItem,
  updateOfferItemDiscount,
  type OfferDiscountType,
  type OfferItemForm,
  type OfferItemKind
} from "./offer-rules";
import { OfferPicker } from "./OfferPicker";

/**
 * Upgraded Offer Items picker & discount editor:
 * - Target Stock Items (MA-xxxx), Ready Builds (BLD-xx), AND Catalog Products.
 * - Per-item Discount Mode: Fixed Offer Price / Fixed EGP Off / Percentage (%).
 * - One-click Bulk Discount bar to apply a uniform % or EGP reduction across all items.
 */
export function OfferItems({ items, onChange, onReload }: {
  items: readonly OfferItemForm[];
  onChange: (items: OfferItemForm[]) => void;
  onReload: () => void;
}) {
  const t = useTranslations("admin.offers.items");
  const locale = useLocale();
  const [bulkType, setBulkType] = useState<"Percent" | "FixedAmount">("Percent");
  const [bulkVal, setBulkVal] = useState("");

  function changeItem(productId: string, dType: OfferDiscountType, value: string) {
    onChange(items.map((item) => item.productId === productId ? updateOfferItemDiscount(item, dType, value) : item));
  }

  function handleBulkApply() {
    if (!bulkVal.trim() || items.length === 0) return;
    onChange(applyBulkDiscount(items, bulkType, bulkVal));
  }

  const kindLabel = (kind?: OfferItemKind) => t(`kinds.${kind ?? "Product"}`);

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
      header: t("mode"),
      cell: (item) => {
        const dType = item.discountType ?? "FixedPrice";
        return (
          <select
            aria-label={t("mode")}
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
            <option value="Percent">{t("percent")}</option>
            <option value="FixedAmount">{t("amountOff")}</option>
            <option value="FixedPrice">{t("fixed")}</option>
          </select>
        );
      }
    },
    {
      key: "value",
      header: t("value"),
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
      <OfferPicker items={items} onChange={onChange} />

      {/* Bulk Discount Bar when items exist */}
      {items.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-small">
          <span className="inline-flex items-center gap-1 font-semibold text-text">
            <Tag className="size-3.5 text-link" aria-hidden="true" />
            {t("bulk")}
          </span>
          <select
            aria-label={t("bulkMode")}
            value={bulkType}
            onChange={(event) => setBulkType(event.target.value as "Percent" | "FixedAmount")}
            className="h-8 rounded-sm border border-border-strong bg-surface px-2 text-small text-text"
          >
            <option value="Percent">{t("percent")}</option>
            <option value="FixedAmount">{t("amountOff")}</option>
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
            {t("applyAll")}
          </Button>
        </div>
      ) : null}

      <DataTable label={t("title")} columns={columns} state={{ status: "ready", data: items }} onRetry={onReload} rowKey={(item) => item.productId} empty={t("empty")} />
    </div>
  );
}
