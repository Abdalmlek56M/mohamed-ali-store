"use client";

import { tierText } from "../../product/price-options";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ConditionBadge } from "@/components/ds/ConditionBadge";
import { formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { usePermissions } from "../use-permissions";
import { SearchBox } from "../kit/FilterBar";
import { listBuilds, searchItems } from "./pos-api";
import { ChipRadio, FormSection } from "./pos-parts";
import { PRICE_OPTIONS, buildLine, itemLine, groupedPrices, soleMatch, type BuildPick, type CartLine, type ItemPick } from "./pos-rules";
import { Check, Package, Plus, RefreshCw } from "lucide-react";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";

type Kind = "item" | "build";

const condition = (value: string) => (value === "New" ? "New" : "Used");

function Result({ children, action, selected }: { children: ReactNode; action: ReactNode; selected?: boolean }) {
  return (
    <li className={`flex items-center gap-2 rounded-2xl p-3 shadow-2xs ring-1 transition-colors duration-150 ease-standard motion-reduce:transition-none sm:gap-4 sm:p-3.5 hover:ring-primary/50 focus-within:ring-primary ${
      selected ? "bg-primary-soft/40 ring-primary/40" : "bg-surface ring-border/70 hover:bg-surface-2/70"
    }`}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">{children}</div>
      {action}
    </li>
  );
}

function ItemResults({ query, onAdd, counts }: { query: string; counts: ReadonlyMap<string, number>; onAdd: (line: CartLine) => void }) {
  const t = useTranslations("admin.pos.picker");
  const locale = useLocale();
  const { has } = usePermissions();
  const fullInventory = has("Inventory.View");
  const { state, reload } = useLoad(useCallback(() => searchItems(query, fullInventory), [query, fullInventory]), "catalog");
  return (
    <Status state={state} reload={reload} isEmpty={(items) => items.length === 0}>
      {(items: ItemPick[]) => items.map((pick) => {
        const count = counts.get(pick.code) ?? 0;
        const full = count >= pick.available;
        return (
          <Result
            key={pick.code}
            selected={count > 0}
            action={<Button aria-label={t("add")} title={t("add")} disabled={full} className="max-sm:w-11 max-sm:px-0" iconStart={full && count ? Check : Plus} onClick={() => onAdd(itemLine(pick))}><span className="hidden sm:inline">{t("add")}</span></Button>}
          >
            <span className="text-body font-bold text-text [overflow-wrap:anywhere]"><bdi>{pick.name}</bdi></span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span dir="ltr" className="font-price text-caption font-medium text-text-2">{pick.code}</span>
              <ConditionBadge condition={condition(pick.condition)} />
              <span className="text-caption text-text-2">{t("available", { count: pick.available })}</span>
              {count > 0 && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-caption font-semibold text-link">{t("inCart", { count })}</span>}
            </span>
            <span className="flex flex-col gap-1 text-caption text-text-2 sm:flex-row sm:flex-wrap sm:gap-x-5">
              {groupedPrices(pick).map(([price, options]) => (
                <span key={price} className="flex flex-wrap items-baseline justify-between gap-x-2 sm:justify-start">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{options.length === PRICE_OPTIONS.length ? t("allPrices") : options.map((option) => tierText(pick.priceLabels, option, locale) ?? t(`prices.${option}`)).join(" · ")}</span>
                  <bdi dir="ltr" className="font-price text-small font-bold tabular-nums text-text">{formatEgp(price, locale)}</bdi>
                </span>
              ))}
            </span>
          </Result>
        );
      })}
    </Status>
  );
}

function BuildResults({ query, onAdd }: { query: string; onAdd: (line: CartLine) => void }) {
  const t = useTranslations("admin.pos.picker");
  const locale = useLocale();
  const { has } = usePermissions();
  const manage = has("Catalog.ManageProducts");
  const { state, reload } = useLoad(useCallback(() => listBuilds(manage), [manage]), "catalog");
  const needle = query.toLowerCase();
  const matching = state.status === "ready"
    ? { ...state, data: state.data.filter((pick) => !needle || `${pick.code} ${pick.name}`.toLowerCase().includes(needle)) }
    : state;
  return (
    <Status state={matching} reload={reload} isEmpty={(builds) => builds.length === 0}>
      {(builds: BuildPick[]) => builds.map((pick) => (
        <Result
          key={pick.code}
          action={<Button aria-label={t("add")} title={t("add")} className="max-sm:w-11 max-sm:px-0" iconStart={Plus} onClick={() => onAdd(buildLine(pick))}><span className="hidden sm:inline">{t("add")}</span></Button>}
        >
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="font-price text-small font-bold text-text">{pick.code}</span>
            <span dir="auto" className="text-body font-medium text-text [overflow-wrap:anywhere] [unicode-bidi:isolate]">{pick.name}</span>
            {pick.parts ? <span className="text-caption text-text-2">{t("parts", { count: pick.parts.length })}</span> : null}
          </span>
          <span className="text-caption text-text-2">{t("buildPrice")} <b dir="ltr" className="font-price text-text">{formatEgp(pick.salePrice, locale)}</b></span>
        </Result>
      ))}
    </Status>
  );
}

interface StatusProps<T> {
  state: { status: "loading" } | { status: "error" } | { status: "ready"; data: T[] };
  reload: () => void;
  isEmpty: (data: T[]) => boolean;
  children: (data: T[]) => ReactNode;
}

function Status<T>({ state, reload, isEmpty, children }: StatusProps<T>) {
  const t = useTranslations("admin.pos.picker");
  if (state.status === "loading") return <p role="status" className="text-body text-text-2">{t("loading")}</p>;
  if (state.status === "error") {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-3 text-body font-semibold text-danger">
        {t("failed")}
        <Button iconStart={RefreshCw} onClick={reload}>{t("retry")}</Button>
      </p>
    );
  }
  if (isEmpty(state.data)) return <p className="text-body text-text-2">{t("empty")}</p>;
  return <ul className="m-0 flex list-none flex-col gap-2 p-0.5 lg:max-h-[26rem] lg:overflow-y-auto">{children(state.data)}</ul>;
}

/** "ماذا تبيع؟": search the stock items or pick a build, and add it to the cart. Enter on a typed or scanned code adds that item at once. */
export function PosPicker({ cart, onAdd }: { cart: readonly CartLine[]; onAdd: (line: CartLine) => void }) {
  const t = useTranslations("admin.pos.picker");
  const { has } = usePermissions();
  const fullInventory = has("Inventory.View");
  const counts = new Map(cart.filter(line => line.kind === "item").map(line => [line.pick.code, line.quantity]));
  const [kind, setKind] = useState<Kind>("item");
  // `?q=` opens the picker already searching; `?add=` (the inventory's "add to the till" actions) adds that item's code at once.
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [searchKey, setSearchKey] = useState(0);
  const addCode = params.get("add");
  const added = useRef(false);

  async function addFromCode(rawText: string): Promise<boolean> {
    const text = normalizeScannedSerial(rawText);
    if (kind !== "item" || text === "") return false;
    try {
      const only = soleMatch(await searchItems(text, fullInventory), text);
      if (!only || only.available < 1) return false;
      onAdd(itemLine(only));
      return true;
    } catch {
      return false;
    }
  }
  useEffect(() => {
    if (!addCode || added.current) return;
    added.current = true;
    void addFromCode(addCode).then((done) => {
      if (!done) {
        setQuery(addCode);
        setSearchKey((k) => k + 1);
      }
    });
    // Only the code the page was opened with matters, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addCode]);

  return (
    <FormSection icon={Package} title={t("title")} aside={
      <div role="radiogroup" aria-label={t("title")} className="flex flex-wrap gap-2">
        {(["item", "build"] as const).map((value) => (
          <ChipRadio key={value} name="pos-kind" label={t(`kinds.${value}`)} selected={kind === value} onSelect={() => setKind(value)} />
        ))}
      </div>
    }>
      <div className="flex items-center gap-2 rounded-2xl bg-primary-soft/35 p-2 ring-1 ring-primary/25">
        <div className="min-w-0 flex-1">
          <SearchBox fill key={searchKey} label={t("search")} value={query} onChange={setQuery} focusKey="pos-items" onEnter={kind === "item" ? addFromCode : undefined} />
        </div>
        {kind === "item" && <BarcodeScanButton
          onScan={(code) => {
            const normalized = normalizeScannedSerial(code);
            void addFromCode(normalized).then((ok) => {
              setQuery(ok ? "" : normalized);
              setSearchKey((k) => k + 1);
            });
          }}
          className="min-h-[44px] shrink-0"
        />}
      </div>
      {kind === "item" ? <ItemResults counts={counts} query={query} onAdd={onAdd} /> : <BuildResults query={query} onAdd={onAdd} />}
    </FormSection>
  );
}
