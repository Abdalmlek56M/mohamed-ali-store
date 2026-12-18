"use client";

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
import { buildLine, itemLine, shownPrice, soleMatch, type BuildPick, type CartLine, type ItemPick } from "./pos-rules";
import { Plus, RefreshCw } from "lucide-react";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";

type Kind = "item" | "build";

const condition = (value: string) => (value === "New" ? "New" : "Used");

function Result({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl bg-surface p-3.5 shadow-2xs ring-1 ring-border/60 transition-all duration-200 ease-standard hover:bg-primary-soft/40 hover:ring-primary/50">
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
      {action}
    </li>
  );
}

function ItemResults({ query, onAdd }: { query: string; onAdd: (line: CartLine) => void }) {
  const t = useTranslations("admin.pos.picker");
  const locale = useLocale();
  const { has } = usePermissions();
  const fullInventory = has("Inventory.View");
  const { state, reload } = useLoad(useCallback(() => searchItems(query, fullInventory), [query, fullInventory]), "catalog");
  return (
    <Status state={state} reload={reload} isEmpty={(items) => items.length === 0}>
      {(items: ItemPick[]) => items.map((pick) => (
        <Result
          key={pick.code}
          action={<Button iconStart={Plus} onClick={() => onAdd(itemLine(pick))}>{t("add")}</Button>}
        >
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="font-price text-small font-bold text-text">{pick.code}</span>
            <span dir="auto" className="text-body font-medium text-text [unicode-bidi:isolate]">{pick.name}</span>
            <ConditionBadge condition={condition(pick.condition)} />
            <span className="text-caption text-text-2">{t("available", { count: pick.available })}</span>
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-caption text-text-2">
            {pick.priceOptions.map((option) => (
              <span key={option}>{t(`prices.${option}`)} <b dir="ltr" className="font-price text-text">{formatEgp(shownPrice(pick, option), locale)}</b></span>
            ))}
          </span>
        </Result>
      ))}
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
          action={<Button iconStart={Plus} onClick={() => onAdd(buildLine(pick))}>{t("add")}</Button>}
        >
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="font-price text-small font-bold text-text">{pick.code}</span>
            <span dir="auto" className="text-body font-medium text-text [unicode-bidi:isolate]">{pick.name}</span>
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
  return <ul className="m-0 flex max-h-[26rem] list-none flex-col gap-2 overflow-y-auto p-0">{children(state.data)}</ul>;
}

/** "ماذا تبيع؟": search the stock items or pick a build, and add it to the cart. Enter on a typed or scanned code adds that item at once. */
export function PosPicker({ onAdd }: { onAdd: (line: CartLine) => void }) {
  const t = useTranslations("admin.pos.picker");
  const { has } = usePermissions();
  const fullInventory = has("Inventory.View");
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
      if (!only) return false;
      onAdd(itemLine(only));
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLInputElement>('[data-focus="pos-items"]')?.focus();
      });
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
    <FormSection title={t("title")}>
      <div role="radiogroup" aria-label={t("title")} className="flex flex-wrap gap-2">
        {(["item", "build"] as const).map((value) => (
          <ChipRadio key={value} name="pos-kind" label={t(`kinds.${value}`)} selected={kind === value} onSelect={() => setKind(value)} />
        ))}
      </div>
      <div className="flex items-center gap-2 rounded-2xl bg-primary-soft/35 p-2 ring-1 ring-primary/25">
        <div className="min-w-0 flex-1">
          <SearchBox key={searchKey} label={t("scanHint")} value={query} onChange={setQuery} focusKey="pos-items" onEnter={addFromCode} />
        </div>
        <BarcodeScanButton
          onScan={(code) => {
            const normalized = normalizeScannedSerial(code);
            void addFromCode(normalized).then((ok) => {
              setQuery(ok ? "" : normalized);
              setSearchKey((k) => k + 1);
            });
          }}
          className="min-h-[44px] shrink-0"
        />
      </div>
      {kind === "item" ? <ItemResults query={query} onAdd={onAdd} /> : <BuildResults query={query} onAdd={onAdd} />}
    </FormSection>
  );
}
