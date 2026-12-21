"use client";

import { BadgePercent, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { Button } from "../kit/Button";
import { useAdminQuery } from "../kit/use-admin-query";
import { usePermissions } from "../use-permissions";
import type { Purchase } from "../purchases/purchases-api";
import { AgreementList } from "./AgreementList";
import { AgreementDialog } from "./AgreementDialog";
import { canManageCommissions, pendingLines } from "./commission-rules";
import { agreements } from "./commissions-api";

export function PurchaseCommissions({ purchase, dirty = false }: { purchase: Purchase; dirty?: boolean }) {
  const t = useTranslations("admin.commissions");
  const { has } = usePermissions();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => agreements({ purchaseId: purchase.id, page, pageSize: 20 }, signal), [purchase.id, page]);
  const visible = has("Purchasing.View");
  const { state, retry } = useAdminQuery(open && visible ? load : null);
  const lines = pendingLines(purchase.lines);
  const editable = canManageCommissions(has) && ["Draft", "PartiallyReceived"].includes(purchase.status) && lines.length > 0;
  if (!visible) return null;
  return (
    <section className="min-w-0 rounded-2xl bg-surface px-4 py-2 shadow-xs ring-1 ring-border/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" icon={BadgePercent} aria-expanded={open} onClick={() => setOpen(!open)}>{t("itemCommissions")}</Button>
        {editable && !dirty && <Button size="sm" icon={Plus} onClick={() => setAdding(true)}>{t("add")}</Button>}
      </div>
      {dirty && editable && <p className="my-2 text-small text-text-2">{t("unsaved")}</p>}
      {open && (state.status === "loading" ? <p role="status">{t("loading")}</p> :
        state.status === "error" ? <div role="alert">{t("error")} <Button onClick={retry}>{t("retry")}</Button></div> :
          <AgreementList onPage={setPage} page={state.data} lines={new Map(purchase.lines.map((row, i) => [row.id, t("lineLabel", { index: i + 1, model: row.modelName, count: row.quantity })]))} onChange={retry} />)}
      {adding && editable && !dirty &&
        <AgreementDialog purchase={purchase} lines={lines} onClose={refresh => {
          setAdding(false);
          if (refresh) { setOpen(true); setPage(1); retry(); }
        }} />}
    </section>
  );
}
