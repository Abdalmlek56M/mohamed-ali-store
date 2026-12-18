"use client";

import { ShoppingBasket, X } from "lucide-react";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ConditionBadge } from "@/components/ui/ConditionBadge";
import { EmptyState } from "@/components/ds/EmptyState";
import { IconButton } from "@/components/ds/IconButton";
import { QuantityStepper } from "@/components/ds/QuantityStepper";
import { Select } from "@/components/ds/Select";
import { formatEgp } from "@/lib/format";
import { FormSection, MoneyInput, usePosError } from "./pos-parts";
import { moneyValid, shownPrice, type BuildLine, type CartLine, type ItemLine, type PosField, type PriceOption } from "./pos-rules";

const condition = (value: string) => (value === "New" ? "New" : "Used");

interface LineProps<L extends CartLine> {
  line: L;
  below: ReadonlySet<string>;
  onChange: (line: L) => void;
  onRemove: () => void;
}

/** A captioned field of a cart line. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-caption font-semibold text-text-3">{label}</span>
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
        <span dir="auto" className="text-body font-semibold text-text [unicode-bidi:isolate]">{name}</span>
        <span className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="font-price text-caption text-text-3">{code}</span>
          {tags}
        </span>
      </div>
      <IconButton icon={X} label={t("remove", { name })} variant="ghost" size="sm" onClick={onRemove} />
    </div>
  );
}

/** The sale price input of a line, with the below-cost mark under it. */
function SalePrice({ label, value, below, onChange }: { label: string; value: string; below: boolean; onChange: (value: string) => void }) {
  const t = useTranslations("admin.pos.cart");
  return (
    <div className="flex flex-col gap-1">
      <MoneyInput label={label} value={value} onChange={onChange} invalid={!moneyValid(value) || below} className="w-full" />
      {below ? <span className="text-caption font-semibold text-danger">{t("belowCost")}</span> : null}
    </div>
  );
}

function ItemCard({ line, below, onChange, onRemove }: LineProps<ItemLine>) {
  const t = useTranslations("admin.pos");
  const locale = useLocale();
  const { pick } = line;
  const isBelow = below.has(pick.code);
  const setOption = (priceOption: PriceOption) => onChange({ ...line, priceOption, salePrice: String(shownPrice(pick, priceOption)) });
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
            {pick.priceOptions.map((option) => <option key={option} value={option}>{t(`picker.prices.${option}`)}</option>)}
          </Select>
        </Cell>
        <Cell label={t("cart.columns.quantity")}>
          <QuantityStepper value={line.quantity} min={1} max={pick.available} onChange={(quantity) => onChange({ ...line, quantity })} />
        </Cell>
        <Cell label={t("cart.columns.shown")}>
          <span dir="ltr" className="flex h-10 items-center font-price text-body text-text-2">{formatEgp(shownPrice(pick, line.priceOption), locale)}</span>
        </Cell>
        <Cell label={t("cart.columns.sale")}>
          <SalePrice label={t("cart.saleOf", { name: pick.code })} value={line.salePrice} below={isBelow} onChange={(salePrice) => onChange({ ...line, salePrice })} />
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
          className={`h-9 whitespace-nowrap rounded-xs px-3 text-body transition-colors duration-120 ease-standard ${
            line.mode === mode ? "bg-primary font-semibold text-on-primary" : "text-text-2 hover:text-text"
          }`}
        >
          {t(`mode.${mode}`)}
        </button>
      ))}
    </div>
  );
}

function BuildCard({ line, below, onChange, onRemove }: LineProps<BuildLine>) {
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
          <Cell label={t("columns.sale")}>
            <SalePrice label={t("saleOf", { name: pick.code })} value={line.salePrice} below={isBelow} onChange={(salePrice) => onChange({ ...line, salePrice })} />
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
  cart: readonly CartLine[];
  /** Codes of the lines the server priced below cost. */
  below: ReadonlySet<string>;
  errors: readonly PosField[];
  onChange: (cart: CartLine[]) => void;
}

/** The lines being sold: price type and quantity for items, whole or part-by-part for builds, and the typed sale price. */
export function PosCart({ cart, below, errors, onChange }: PosCartProps) {
  const t = useTranslations("admin.pos.cart");
  const error = usePosError(errors);
  const patch = (line: CartLine) => onChange(cart.map((entry) => (entry.key === line.key ? line : entry)));
  const remove = (key: string) => onChange(cart.filter((entry) => entry.key !== key));
  const problems = (["lines", "salePrice", "parts"] as const).map(error).filter((message) => message !== null);

  return (
    <FormSection title={t("title")} badge={cart.length > 0 ? <span className="font-price text-body text-text-3">{cart.length}</span> : undefined}>
      {cart.length === 0 ? (
        <EmptyState icon={ShoppingBasket} title={t("empty")} className="py-8" />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {cart.map((line) =>
            line.kind === "item" ? (
              <ItemCard key={line.key} line={line} below={below} onChange={patch} onRemove={() => remove(line.key)} />
            ) : (
              <BuildCard key={line.key} line={line} below={below} onChange={patch} onRemove={() => remove(line.key)} />
            )
          )}
        </ul>
      )}
      <p className="text-caption text-text-3">{t("note")}</p>
      {problems.map((message) => <p key={message} role="alert" className="text-caption text-danger">{message}</p>)}
    </FormSection>
  );
}
