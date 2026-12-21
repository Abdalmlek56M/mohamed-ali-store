"use client";

import { tierText } from "../../product/price-options";

import { Info, ShoppingBasket, X } from "lucide-react";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ConditionBadge } from "@/components/ds/ConditionBadge";
import { EmptyState } from "@/components/ds/EmptyState";
import { IconButton } from "@/components/ds/IconButton";
import { QuantityStepper } from "@/components/ds/QuantityStepper";
import { Select } from "@/components/ds/Select";
import { formatEgp } from "@/lib/format";
import type { PosPreview } from "./pos-api";
import { FormSection, MoneyInput, usePosError } from "./pos-parts";
import { moneyValid, shownPrice, type BuildLine, type CartLine, type ItemLine, type PosField, type PriceOption } from "./pos-rules";

const condition = (value: string) => (value === "New" ? "New" : "Used");

interface LineProps<L extends CartLine> {
  line: L;
  quote?: PosPreview["lines"][number];
  below: ReadonlySet<string>;
  onChange: (line: L) => void;
  onRemove: () => void;
}

/** A captioned field of a cart line. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-caption font-semibold text-text-2">{label}</span>
      {children}
    </div>
  );
}

function LineCard({ below, children }: { below: boolean; children: ReactNode }) {
  return (
    <li className={`flex flex-col gap-3 rounded-2xl p-4 shadow-2xs ring-1 transition-all duration-200 ease-standard ${below ? "bg-danger-soft/60 ring-danger" : "bg-surface ring-border/60"}`}>{children}</li>
  );
}

function LineHead({ name, code, tags, onRemove }: { name: string; code: string; tags?: ReactNode; onRemove: () => void }) {
  const t = useTranslations("admin.pos.cart");
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-body font-bold text-text [overflow-wrap:anywhere]"><bdi>{name}</bdi></span>
        <span className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="font-price text-caption text-text-3">{code}</span>
          {tags}
        </span>
      </div>
      <IconButton className="max-sm:size-11" icon={X} label={t("remove", { name })} variant="ghost" size="sm" onClick={onRemove} />
    </div>
  );
}

/** The sale price input of a line, with the below-cost mark under it. */
function SalePrice({ label, value, below, onChange, automatic = false, previewPrice }: { automatic?: boolean; previewPrice?: number; label: string; value: string; below: boolean; onChange: (value: string) => void }) {
  const t = useTranslations("admin.pos.cart");
  return (
    <div className="flex flex-col gap-1">
      <MoneyInput
        label={label} value={value} onChange={onChange}
        placeholder={automatic && previewPrice != null ? String(previewPrice) : undefined}
        invalid={(!(automatic && value === "") && !moneyValid(value)) || below}
        className={automatic && value === "" ? "w-full placeholder:text-text" : "w-full"}
      />
      {below ? <span className="text-caption font-semibold text-danger">{t("belowCost")}</span> : null}
    </div>
  );
}

function ItemCard({ line, quote, below, onChange, onRemove }: LineProps<ItemLine>) {
  const t = useTranslations("admin.pos");
  const locale = useLocale();
  const { pick } = line;
  const isBelow = below.has(pick.code);
  const setOption = (priceOption: PriceOption) => onChange({ ...line, priceOption, salePrice: "" });
  return (
    <LineCard below={isBelow}>
      <LineHead
        name={pick.name}
        code={pick.code}
        onRemove={onRemove}
        tags={(
          <>
            <ConditionBadge condition={condition(pick.condition)} />
            <span className="text-caption text-text-2">{pick.warrantyLabel ?? t("cart.noWarranty")}</span>
          </>
        )}
      />
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
        <Cell label={t("cart.columns.option")}>
          <Select
            label={t("cart.columns.option")}
            hideLabel
            value={line.priceOption}
            onChange={(event) => setOption(event.target.value as PriceOption)}
          >
            {pick.priceOptions.map((option) => <option key={option} value={option}>{tierText(pick.priceLabels, option, locale) ?? t(`picker.prices.${option}`)}</option>)}
          </Select>
        </Cell>
        <Cell label={t("cart.columns.quantity")}>
          <QuantityStepper value={line.quantity} min={1} max={pick.available} onChange={(quantity) => onChange({ ...line, quantity })} />
        </Cell>
        <Cell label={t("cart.columns.shown")}>
          <span className="flex min-h-10 items-center font-price text-body font-semibold tabular-nums text-text-2 [overflow-wrap:anywhere]">
            <bdi dir="ltr">{formatEgp(shownPrice(pick, line.priceOption), locale)}</bdi>
          </span>
        </Cell>
        <Cell label={t(line.salePrice === "" ? (quote?.offerUnitPrice != null ? "cart.offer" : "cart.automatic") : "cart.manual")}>
          <SalePrice automatic previewPrice={quote?.salePrice} label={t("cart.saleOf", { name: pick.code })} value={line.salePrice} below={isBelow} onChange={(salePrice) => onChange({ ...line, salePrice })} />
        </Cell>
      </div>
    </LineCard>
  );
}

function ModeToggle({ line, onChange }: { line: BuildLine; onChange: (line: BuildLine) => void }) {
  const t = useTranslations("admin.pos.cart");
  return (
    <div role="radiogroup" aria-label={t("mode.label")} className="inline-flex rounded-sm border border-border-strong bg-surface-2 p-0.5">
      {(["whole", "split"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={line.mode === mode}
          onClick={() => onChange({ ...line, mode })}
          className={`min-h-11 rounded-xl px-3 text-body transition-colors duration-150 ease-standard motion-reduce:transition-none ${
            line.mode === mode ? "bg-primary font-semibold text-on-primary" : "text-text-2 hover:text-text"
          }`}
        >
          {t(`mode.${mode}`)}
        </button>
      ))}
    </div>
  );
}

function BuildCard({ line, quote, below, onChange, onRemove }: LineProps<BuildLine>) {
  const t = useTranslations("admin.pos.cart");
  const locale = useLocale();
  const { pick } = line;
  const split = line.mode === "split";
  const isBelow = below.has(pick.code);
  return (
    <LineCard below={isBelow}>
      <LineHead name={pick.name} code={pick.code} onRemove={onRemove} tags={<span className="text-caption font-semibold text-text-2">{t("build")}</span>} />
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
        <div className="col-span-2">
          {pick.splittable ? <ModeToggle line={line} onChange={onChange} /> : <span className="text-caption text-text-2">{t("wholeHint")}</span>}
        </div>
        <Cell label={t("columns.shown")}>
          <span dir="ltr" className="flex h-10 items-center font-price text-body text-text-2">{formatEgp(pick.salePrice, locale)}</span>
        </Cell>
        {split ? null : (
          <Cell label={t(line.salePrice === "" ? (quote?.offerUnitPrice != null ? "offer" : "automatic") : "manual")}>
            <SalePrice automatic previewPrice={quote?.salePrice} label={t("saleOf", { name: pick.code })} value={line.salePrice} below={isBelow} onChange={(salePrice) => onChange({ ...line, salePrice })} />
          </Cell>
        )}
      </div>
      {split ? (
        <div className="flex flex-col gap-2 rounded-sm bg-surface-2 p-3">
          <p className="text-caption text-text-2">{t("splitHint")}</p>
          {(pick.parts ?? []).map((part) => {
            const state = line.parts[part.unitId]!;
            const setPart = (change: Partial<typeof state>) => onChange({ ...line, parts: { ...line.parts, [part.unitId]: { ...state, ...change } } });
            const partBelow = below.has(part.code);
            return (
              <div key={part.unitId} className={`grid grid-cols-[1fr_auto] items-center gap-3 rounded-sm border p-2.5 ${partBelow ? "border-danger bg-danger-soft" : "border-border bg-surface"}`}>
                <label className="flex min-h-10 min-w-0 items-center gap-2.5">
                  <input
                    type="checkbox"
                    aria-label={t("selectPart", { name: part.name })}
                    checked={state.selected}
                    onChange={(event) => setPart({ selected: event.target.checked })}
                    className="size-[18px] shrink-0 accent-primary"
                  />
                  <span className="min-w-0">
                    <span dir="auto" className="block text-body text-text [unicode-bidi:isolate]">{part.name}</span>
                    <span className="flex flex-wrap items-center gap-2 text-caption text-text-3">
                      <span dir="ltr" className="font-price">{part.code}</span>
                      <ConditionBadge condition={condition(part.condition)} />
                      <span dir="ltr" className="font-price">{formatEgp(part.partPrice, locale)}</span>
                    </span>
                  </span>
                </label>
                {state.selected ? (
                  <SalePrice label={t("saleOf", { name: part.code })} value={state.salePrice} below={partBelow} onChange={(salePrice) => setPart({ salePrice })} />
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </LineCard>
  );
}

interface PosCartProps {
  preview: PosPreview | null;
  cart: readonly CartLine[];
  /** Codes of the lines the server priced below cost. */
  below: ReadonlySet<string>;
  errors: readonly PosField[];
  onChange: (cart: CartLine[]) => void;
}

/** The lines being sold: price type and quantity for items, whole or part-by-part for builds, and the typed sale price. */
export function PosCart({ cart, preview, below, errors, onChange }: PosCartProps) {
  const t = useTranslations("admin.pos.cart");
  const error = usePosError(errors);
  const prices = new Map(preview?.lines.map((line) => [line.code, line]));
  const patch = (line: CartLine) => onChange(cart.map((entry) => (entry.key === line.key ? line : entry)));
  const remove = (key: string) => onChange(cart.filter((entry) => entry.key !== key));
  const problems = (["lines", "salePrice", "parts"] as const).map(error).filter((message) => message !== null);

  return (
    <FormSection icon={ShoppingBasket} title={t("title")} badge={cart.length > 0 ? <span className="rounded-full bg-surface-2 px-2 font-price text-small font-semibold text-text-2">{cart.length}</span> : undefined}>
      {cart.length === 0 ? (
        <EmptyState icon={ShoppingBasket} title={t("empty")} className="py-8" />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {cart.map((line) =>
            line.kind === "item" ? (
              <ItemCard key={line.key} quote={prices.get(line.pick.code)} line={line} below={below} onChange={patch} onRemove={() => remove(line.key)} />
            ) : (
              <BuildCard key={line.key} quote={prices.get(line.pick.code)} line={line} below={below} onChange={patch} onRemove={() => remove(line.key)} />
            )
          )}
        </ul>
      )}
      {cart.length > 0 && <p className="flex items-start gap-2 rounded-xl bg-surface-2 p-3 text-small leading-relaxed text-text-2">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />{t("note")}
      </p>}
      {problems.map((message) => <p key={message} role="alert" className="text-caption text-danger">{message}</p>)}
    </FormSection>
  );
}
