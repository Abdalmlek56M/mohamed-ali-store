"use client";

import { Boxes, Cpu, Package, Plus } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { formatEgp } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Pager } from "../kit/Pager";
import { TextField } from "../kit/TextField";
import { useAdminQuery } from "../kit/use-admin-query";
import { usePermissions } from "../use-permissions";
import { fetchOfferAssemblies, fetchOfferStockItems, fetchProducts } from "./offers-api";
import {
  addOfferAssembly, addOfferItem, addOfferStockItem, filterAssemblies, filterProducts,
  filterStockItems, stockItemOfferBasePrice, type OfferItemForm, type OfferItemKind
} from "./offer-rules";

const sources = [
  { key: "StockItem", permission: "Inventory.View", icon: Boxes },
  { key: "Assembly", permission: "Catalog.ManageProducts", icon: Cpu },
  { key: "Product", permission: "Catalog.View", icon: Package }
] as const;

type Props = { items: readonly OfferItemForm[]; onChange: (items: OfferItemForm[]) => void };

export function OfferPicker(props: Props) {
  const t = useTranslations("admin.offers.items");
  const { has } = usePermissions();
  const [selected, setSelected] = useState<OfferItemKind>();
  const available = sources.filter(({ permission }) => has(permission));
  const tab = available.find(({ key }) => key === selected)?.key ?? available[0]?.key;
  if (!tab) return <p className="text-small text-text-2">{t("noAccess")}</p>;
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface-2 p-3">
      <div role="group" aria-label={t("chooseSource")} className="flex gap-1">
        {available.map(({ key, icon: Icon }) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setSelected(key)}
            className={cx("flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-caption font-semibold sm:flex-row",
              tab === key ? "bg-primary text-on-primary" : "text-text-2 hover:bg-surface")}>
            <Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t(`sources.${key}`)}
          </button>
        ))}
      </div>
      <Results key={tab} tab={tab} {...props} />
    </div>
  );
}

function Results({ tab, items, onChange }: Props & { tab: OfferItemKind }) {
  const t = useTranslations("admin.offers.items");
  const locale = useLocale();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useDebouncedValue(search.trim(), 250);
  const remote = tab !== "Assembly";
  const term = remote ? query : "";
  const load = useCallback(async (signal: AbortSignal) => {
    if (tab === "StockItem") return { type: tab, data: await fetchOfferStockItems(term, page, signal) } as const;
    if (tab === "Product") return { type: tab, data: await fetchProducts(term, page, signal) } as const;
    return { type: tab, data: await fetchOfferAssemblies(signal) } as const;
  }, [tab, page, term]);
  const waiting = remote && query !== search.trim();
  const { state, retry } = useAdminQuery(waiting ? null : load);
  const result = state.status === "ready" ? state.data : null;
  const chosen = items.map((item) => item.productId);
  const rows = !result ? [] : result.type === "StockItem"
    ? filterStockItems(result.data.items, "", chosen).map((s) => ({
        id: s.id, name: s.modelName, code: s.code, price: stockItemOfferBasePrice(s), add: () => onChange(addOfferStockItem(items, s))
      }))
    : result.type === "Product"
      ? filterProducts(result.data.items, "", chosen).map((p) => ({
          id: p.id, name: p.name, code: p.sku, price: p.basePrice, add: () => onChange(addOfferItem(items, p))
        }))
      : filterAssemblies(result.data, search, chosen).map((b) => ({
          id: b.id, name: (locale === "ar" ? b.publicTitleAr : b.publicTitleEn) || b.name,
          code: b.code, price: b.salePrice, add: () => onChange(addOfferAssembly(items, b))
        }));
  const info = result && result.type !== "Assembly" ? result.data : null;
  return (
    <>
      <TextField label={t("search")} name="productSearch" value={search} placeholder={t("searchPlaceholder")}
        onChange={(value) => { setSearch(value); setPage(1); }} />
      {state.status === "loading" ? <p role="status" className="text-small text-text-2">{t("loading")}</p> :
        state.status === "error" ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-small">
            {t("failed")}<Button type="button" variant="outline" size="sm" onClick={retry}>{t("retry")}</Button>
          </div>
        ) : rows.length ? (
          <ul key={page} className="m-0 max-h-60 list-none divide-y divide-border overflow-y-auto rounded-xl bg-surface p-1">
            {rows.map((row) => (
              <li key={row.id}>
                <button type="button" onClick={row.add} aria-label={t("addNamed", { name: row.name })}
                  className="flex min-h-12 w-full items-center gap-2 rounded-lg p-2 text-start text-small hover:bg-surface-2">
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <bdi className="block font-semibold">{row.name}</bdi>
                    <bdi dir="ltr" className="font-mono text-caption text-text-2">{row.code}</bdi>
                  </span>
                  <span className="font-price tabular-nums">{formatEgp(row.price, locale)}</span>
                  <Plus className="size-5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : <p role="status" className="text-small text-text-2">{t(info?.total ? "allPicked" : "noMatches")}</p>}
      {info && info.total > 0 ? <Pager info={info} onPage={setPage} /> : null}
    </>
  );
}
