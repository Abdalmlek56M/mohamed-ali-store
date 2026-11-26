"use client";

import { Mail, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Checkbox } from "@/components/ds/Checkbox";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { Price } from "@/components/ds/Price";
import { PriceRange } from "@/components/ds/PriceRange";
import { QuantityStepper } from "@/components/ds/QuantityStepper";
import { Radio } from "@/components/ds/Radio";
import { SearchField } from "@/components/ds/SearchField";
import { Select } from "@/components/ds/Select";
import { Switch } from "@/components/ds/Switch";
import { TextField } from "@/components/ds/TextField";
import { Textarea } from "@/components/ds/Textarea";
import { KitBlock, KitCell, KitSection } from "./KitSection";

const GRID = "grid gap-6 sm:grid-cols-2 xl:grid-cols-3";

export function KitForms() {
  const t = useTranslations("kit");
  const [name, setName] = useState(t("s.personName"));
  const [quantity, setQuantity] = useState(2);
  const [range, setRange] = useState({ min: "1000", max: "" });
  const [delivery, setDelivery] = useState("delivery");
  const [query, setQuery] = useState("");

  return (
    <KitSection id="forms" title={t("section.forms")}>
      <KitBlock title="TextField" note={t("hoverHint")}>
        <div className={GRID}>
          <KitCell caption={t("state.default")}>
            <TextField label={t("s.fullName")} helper={t("s.nameHelper")} placeholder={t("s.personName")} />
          </KitCell>
          <KitCell caption={`${t("state.selected")} · ${t("s.clear")}`}>
            <TextField label={t("s.fullName")} value={name} onChange={(e) => setName(e.target.value)} onClear={() => setName("")} />
          </KitCell>
          <KitCell caption={t("state.empty")}>
            <TextField label={t("s.fullName")} value="" onChange={() => undefined} placeholder={t("s.personName")} required />
          </KitCell>
          <KitCell caption={t("state.error")}>
            <TextField label={t("s.fullName")} error={t("s.nameError")} defaultValue="Ah" required />
          </KitCell>
          <KitCell caption={t("state.disabled")}>
            <TextField label={t("s.fullName")} defaultValue={t("s.personName")} disabled />
          </KitCell>
          <KitCell caption="startIcon">
            <TextField label={t("s.email")} startIcon={Mail} type="email" placeholder="name@example.com" />
          </KitCell>
          <KitCell caption="prefixText">
            <TextField label={t("s.phone")} startIcon={Phone} prefixText="+20" type="tel" placeholder="100 000 0000" />
          </KitCell>
          <KitCell caption="suffixText · sm">
            <TextField label={t("s.amount")} size="sm" suffixText={t("s.currency")} type="number" defaultValue="500" />
          </KitCell>
          <KitCell caption="lg">
            <TextField label={t("s.fullName")} size="lg" placeholder={t("s.personName")} />
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="Textarea · Select">
        <div className={GRID}>
          <KitCell caption={t("state.default")}>
            <Textarea label={t("s.notes")} placeholder={t("s.notesHint")} />
          </KitCell>
          <KitCell caption={t("state.error")}>
            <Textarea label={t("s.notes")} error={t("s.notesError")} />
          </KitCell>
          <KitCell caption={t("state.disabled")}>
            <Textarea label={t("s.notes")} disabled />
          </KitCell>
          <KitCell caption={t("state.default")}>
            <Select label={t("s.city")} defaultValue="alex">
              <option value="alex">{t("s.alexandria")}</option>
              <option value="cairo">{t("s.cairo")}</option>
              <option value="giza">{t("s.giza")}</option>
            </Select>
          </KitCell>
          <KitCell caption={t("state.error")}>
            <Select label={t("s.city")} error={t("s.cityError")} defaultValue="">
              <option value="" disabled>
                {t("s.choose")}
              </option>
              <option value="alex">{t("s.alexandria")}</option>
            </Select>
          </KitCell>
          <KitCell caption={t("state.disabled")}>
            <Select label={t("s.city")} disabled defaultValue="alex">
              <option value="alex">{t("s.alexandria")}</option>
            </Select>
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="Checkbox · Radio · Switch">
        <div className={GRID}>
          <div className="flex flex-col gap-3">
            <Checkbox label={t("s.offers")} />
            <Checkbox label={t("s.offers")} defaultChecked helper={t("s.offersHelper")} />
            <Checkbox label={t("s.offers")} disabled />
            <Checkbox label={t("s.offers")} disabled defaultChecked />
            <Checkbox label={t("s.terms")} error={t("s.termsError")} />
          </div>
          <div className="flex flex-col gap-3">
            <Radio name="kit-radio" label={t("s.pickup")} defaultChecked />
            <Radio name="kit-radio" label={t("s.delivery")} helper={t("s.deliveryHelper")} />
            <Radio name="kit-radio-off" label={t("s.pickup")} disabled />
            <Radio name="kit-radio-off-2" label={t("s.pickup")} disabled defaultChecked />
          </div>
          <div className="flex flex-col gap-3">
            <Switch label={t("s.inStockOnly")} />
            <Switch label={t("s.inStockOnly")} defaultChecked />
            <Switch label={t("s.inStockOnly")} disabled />
            <Switch label={t("s.inStockOnly")} disabled defaultChecked />
          </div>
        </div>
      </KitBlock>

      <KitBlock title="QuantityStepper · PriceRange">
        <div className={GRID}>
          <KitCell caption={t("state.default")}>
            <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={5} />
          </KitCell>
          <KitCell caption={`${t("s.max")}`}>
            <QuantityStepper value={5} onChange={() => undefined} min={1} max={5} size="sm" />
          </KitCell>
          <KitCell caption={t("state.disabled")}>
            <QuantityStepper value={1} onChange={() => undefined} disabled size="lg" />
          </KitCell>
          <KitCell caption={t("state.default")} className="sm:col-span-2 xl:col-span-1">
            <PriceRange legend={t("s.price")} value={range} onChange={setRange} />
          </KitCell>
          <KitCell caption={t("state.error")} className="sm:col-span-2 xl:col-span-1">
            <PriceRange legend={t("s.price")} value={{ min: "5000", max: "1000" }} onChange={() => undefined} error={t("s.rangeError")} />
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="SearchField">
        <div className="flex flex-col gap-6">
          <KitCell caption={`${t("s.categorySelect")} · ${t("s.suggestions")}`}>
            <SearchField
              placeholder={t("s.searchPlaceholder")}
              value={query}
              onValueChange={setQuery}
              onSubmit={(e) => e.preventDefault()}
              categories={[
                { value: "gpu", label: t("s.graphicsCards") },
                { value: "cpu", label: t("s.processors") }
              ]}
              suggestions={
                <ul className="p-2 text-body text-text">
                  <li className="rounded-sm px-3 py-2 hover:bg-surface-3">{t("s.productName")}</li>
                  <li className="rounded-sm px-3 py-2 hover:bg-surface-3">{t("s.graphicsCards")}</li>
                </ul>
              }
            />
          </KitCell>
          <KitCell caption={t("s.plain")}>
            <SearchField placeholder={t("s.searchPlaceholder")} onSubmit={(e) => e.preventDefault()} className="max-w-md" />
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="ChoiceTile" note={t("s.choiceNote")}>
        <div className={GRID}>
          <ChoiceTile name="kit-delivery" value="delivery" title={t("s.delivery")} description={t("s.deliveryHelper")} trailing={<Price amount={60} size="sm" />} checked={delivery === "delivery"} onChange={() => setDelivery("delivery")} />
          <ChoiceTile name="kit-delivery" value="pickup" title={t("s.pickup")} description={t("s.pickupHelper")} checked={delivery === "pickup"} onChange={() => setDelivery("pickup")} />
          <ChoiceTile name="kit-delivery-off" value="off" title={t("s.delivery")} description={t("s.deliveryHelper")} disabled />
        </div>
      </KitBlock>
    </KitSection>
  );
}
