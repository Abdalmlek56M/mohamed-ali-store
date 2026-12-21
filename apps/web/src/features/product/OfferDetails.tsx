import { useLocale, useTranslations } from "next-intl";
import { formatEgp } from "@/lib/format";
import { offerSnapshot, type OfferSnapshot } from "./offer-rules";

/** Recorded offer per unit. Coupon shares and the total discount stay in the document's totals. */
export function OfferDetails({ line }: { line: OfferSnapshot }) {
  const t = useTranslations("offerDetails");
  const locale = useLocale();
  const snapshot = offerSnapshot(line);
  if (!snapshot) return null;
  const title = locale === "ar" ? snapshot.offerTitleAr : snapshot.offerTitleEn;
  return (
    <span className="flex max-w-full flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-caption font-medium text-text-2 [overflow-wrap:anywhere] print:text-[10px]">
      {title ? <bdi className="font-semibold">{title}</bdi> : null}
      <span>{t("perUnit")}</span>
      <del className="font-price tabular-nums"><bdi>{formatEgp(snapshot.originalUnitPrice, locale)}</bdi></del>
      <bdi className="font-price font-bold tabular-nums text-success print:text-text">{formatEgp(snapshot.offerUnitPrice, locale)}</bdi>
    </span>
  );
}
