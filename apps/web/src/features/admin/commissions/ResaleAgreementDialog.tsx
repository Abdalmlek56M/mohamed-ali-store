"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { OrderReturn } from "../aftersales/aftersales-api";
import { fetchStockItems } from "../inventory/inventory-api";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { useAdminQuery } from "../kit/use-admin-query";
import { AgreementDialog } from "./AgreementDialog";

/** Match the exact returned unit, even when other units of its model are available. */
export function ResaleAgreementDialog({ row, onClose }: { row: OrderReturn; onClose: () => void }) {
  const t = useTranslations("admin.commissions");
  const load = useCallback(async () => {
    if (!row.itemCode || !row.unitId) return null;
    const stock = await fetchStockItems({ search: row.itemCode, page: 1 });
    const item = stock.items.find(candidate => candidate.code === row.itemCode);
    const unit = item?.units.find(candidate => candidate.id === row.unitId);
    if (!item || unit?.status !== "Available") return null;
    return { id: unit.id, stockItemId: item.id, rowVersion: unit.rowVersion, model: item.modelName,
      code: item.code, price: item.price, cost: unit.acquisitionCost };
  }, [row.itemCode, row.unitId]);
  const { state, retry } = useAdminQuery(load);
  if (state.status === "ready" && state.data) return <AgreementDialog unit={state.data} onClose={onClose} />;
  return (
    <Dialog open title={t("resaleTitle")} onClose={onClose}>
      {state.status === "loading" ? <p role="status">{t("loading")}</p> : (
        <>
          <p role="alert">{t(state.status === "error" ? "error" : "resaleUnavailable")}</p>
          <Button onClick={retry}>{t("retry")}</Button>
        </>
      )}
    </Dialog>
  );
}
