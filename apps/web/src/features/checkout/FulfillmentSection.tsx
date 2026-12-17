"use client";

import { Store, Truck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Amount } from "@/components/ds/Amount";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { localizedName } from "@/lib/localized-name";
import { CheckoutSection, useFieldError, type SectionProps } from "./form-parts";
import type { Quote } from "./use-quote";

interface FulfillmentSectionProps extends SectionProps {
  pickupEnabled: boolean;
  pickupAddress: string | null;
  governorates: Schemas["GovernorateShippingRate"][];
  quote: Quote | null;
}

/** Pickup (when the owner enabled it) or delivery to any governorate with complete Egyptian address fields. */
export function FulfillmentSection({ form, set, errors, pickupEnabled, pickupAddress, governorates, quote }: FulfillmentSectionProps) {
  const t = useTranslations("checkout.fulfillment");
  const locale = useLocale();
  const isAr = locale === "ar";
  const error = useFieldError(errors);
  const delivery = form.fulfillment === "Delivery";
  const fee = delivery && quote ? (quote.shippingFee > 0 ? <Amount amount={quote.shippingFee} /> : t("free")) : undefined;

  return (
    <CheckoutSection number={2} title={t("title")}>
      <div role="radiogroup" aria-label={t("title")} className="grid gap-3 sm:grid-cols-2">
        {pickupEnabled ? (
          <ChoiceTile
            name="fulfillment" value="Pickup" icon={Store} checked={form.fulfillment === "Pickup"} onChange={() => set("fulfillment", "Pickup")}
            title={t("pickup")} description={pickupAddress ?? t("pickupBody")} trailing={t("free")}
          />
        ) : null}
        <ChoiceTile
          name="fulfillment" value="Delivery" icon={Truck} checked={delivery} onChange={() => set("fulfillment", "Delivery")}
          title={t("delivery")} description={t("deliveryBody")} trailing={fee}
        />
      </div>
      {delivery ? (
        <div className="animate-fade-in grid gap-4 sm:grid-cols-2">
          <Select
            label={t("governorate")} name="governorate" value={form.governorate} onChange={(e) => set("governorate", e.target.value)}
            required error={error("governorate")} helper={quote?.deliveryTime ? t("deliveryTime", { time: quote.deliveryTime }) : undefined}
          >
            <option value="">{t("governoratePlaceholder")}</option>
            {governorates.map((governorate) => (
              <option key={governorate.code} value={governorate.code}>{localizedName(governorate, locale)}</option>
            ))}
          </Select>
          <TextField
            label={t("area")}
            name="area"
            value={form.area}
            onChange={(e) => set("area", e.target.value)}
            placeholder={isAr ? "الحي أو المنطقة" : "District or neighborhood"}
            autoComplete="address-level2"
            required
            error={error("area")}
          />
          <TextField
            wrapperClassName="sm:col-span-2"
            label={t("street")}
            name="street"
            value={form.street}
            onChange={(e) => set("street", e.target.value)}
            placeholder={isAr ? "اسم الشارع والرقم" : "Street name and number"}
            autoComplete="street-address"
            required
            error={error("street")}
          />
          <TextField
            label={t("building")}
            name="building"
            value={form.building}
            onChange={(e) => set("building", e.target.value)}
            placeholder={isAr ? "رقم المبنى" : "Building no."}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label={isAr ? "الدور" : "Floor"}
              name="floor"
              value={form.floor}
              onChange={(e) => set("floor", e.target.value)}
              placeholder={isAr ? "رقم الدور" : "Floor"}
            />
            <TextField
              label={isAr ? "الشقة" : "Apartment"}
              name="apartment"
              value={form.apartment}
              onChange={(e) => set("apartment", e.target.value)}
              placeholder={isAr ? "رقم الشقة" : "Apt"}
            />
          </div>
          <TextField
            wrapperClassName="sm:col-span-2"
            label={t("landmark")}
            name="landmark"
            value={form.landmark}
            onChange={(e) => set("landmark", e.target.value)}
            placeholder={isAr ? "مثال: بجانب صيدلية أو علامة مميزة — سيصل لمندوب الشحن مع العنوان" : "e.g. Next to a known landmark (shared with courier)"}
          />
        </div>
      ) : null}
    </CheckoutSection>
  );
}
