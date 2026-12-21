"use client";

import { PackagePlus } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { toFormErrors } from "../kit/form-errors";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import { setItemsHidden, type StockItem } from "./inventory-api";
import { photosTooFew } from "./inventory-rules";
import { RestockDialog } from "./RestockDialog";
import { BanIcon, CartIcon, CopyIcon, ExternalIcon, EyeIcon } from "@/components/ds/icons";
import { Button, buttonClass, buttonIconSize } from "../kit/Button";

/** What staff can do with the item from its page: repeat it as a new purchase line, hide or show it, sell it, or see it on the store. */
export function StockItemActions({ item, onChanged }: { item: StockItem; onChanged: () => Promise<void> }) {
  const t = useTranslations("admin.inventory.detail.actions");
  const toast = useToast();
  const { has } = usePermissions();
  const [busy, setBusy] = useState(false);
  const [restocking, setRestocking] = useState(false);
  const lastCost = has("Inventory.ViewCosts") ? item.units.at(-1)?.acquisitionCost ?? null : null;

  async function toggleHidden() {
    setBusy(true);
    try {
      await setItemsHidden([item.id], !item.isHidden);
      await onChanged();
      toast(t(item.isHidden ? (photosTooFew(item) ? "shownNeedsPhotos" : "shownDone") : "hiddenDone"));
    } catch (error) {
      toast(toFormErrors(error, t("failed")).general ?? t("failed"), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
      {has("Inventory.StockAdjust") && item.condition === "New" ? (
        <Button variant="primary" icon={PackagePlus} onClick={() => setRestocking(true)}>{t("restock")}</Button>
      ) : null}
      {has("Sales.CreatePOS") ? (
        <Link href={`/cashier?add=${encodeURIComponent(item.code)}`} className={buttonClass()}>
          <CartIcon size={buttonIconSize()} />{t("sell")}
        </Link>
      ) : null}
      {has("Purchasing.CreateOrder") ? (
        <Link href={`/admin/purchases/new?copyFrom=${item.id}`} className={buttonClass()}>
          <CopyIcon size={buttonIconSize()} />{t("repeat")}
        </Link>
      ) : null}
      {has("Inventory.StockAdjust") ? (
        <Button icon={item.isHidden ? EyeIcon : BanIcon} className="max-sm:h-auto max-sm:min-h-11 max-sm:px-2 max-sm:text-caption" loading={busy} onClick={() => void toggleHidden()}>{t(item.isHidden ? "show" : "hide")}</Button>
      ) : null}
      {item.isPublished ? (
        <Link href={`/p/${item.code}`} target="_blank" rel="noreferrer" className={buttonClass()}>
          <ExternalIcon size={buttonIconSize()} />{t("viewOnStore")}
        </Link>
      ) : null}
      {restocking ? <RestockDialog item={item} lastCost={lastCost} onClose={() => setRestocking(false)} onDone={() => void onChanged()} /> : null}
    </div>
  );
}
