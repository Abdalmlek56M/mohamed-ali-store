"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ApiError } from "@mas/api-client";
import { Pager } from "../kit/Pager";
import { Link } from "@/i18n/navigation";
import { formatDate, formatEgp } from "@/lib/format";
import { Button } from "../kit/Button";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import { bases, canManageCommissions, costBasis, referenceLabel } from "./commission-rules";
import { cancelAgreement, type Agreement } from "./commissions-api";

export function AgreementList({ page, onPage, onChange, lines }: {
  page: { items: Agreement[]; page: number; pageSize: number; total: number }; onPage: (value: number) => void; onChange: () => void; lines?: Map<string, string>;
}) {
  const t = useTranslations("admin.commissions");
  const locale = useLocale();
  const { has } = usePermissions();
  const [selected, setSelected] = useState<Agreement | null>(null);
  const { items } = page;
  const toast = useToast();

  async function cancel() {
    if (!selected || !canManageCommissions(has)) return;
    try {
      await cancelAgreement(selected);
      toast(t("saved"));
      onChange();
    } catch (error) {
      toast(t(error instanceof ApiError && error.problem.code === "IDEMPOTENCY_KEY_CONFLICT" ? "keyConflict" : "changed"), "error");
      setSelected(null);
      onChange();
    }
  }

  return (
    <>
      {!items.length && <p className="m-0 text-small text-text-2">{t("noAgreements")}</p>}
      <ul className="m-0 list-none divide-y divide-border p-0">
        {items.map(row => {
          const hidden = costBasis(row.basis) && !has("Inventory.ViewCosts");
          const rate = hidden ? null : row.ratePercent;
          const term = rate != null ? rate + "%" : row.fixedAmount != null ? formatEgp(row.fixedAmount, locale) : null;
          return (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-small">
              <div className="flex min-w-0 flex-1 basis-52 flex-col gap-1 [overflow-wrap:anywhere]">
                <div className="font-semibold">{lines ? <bdi>{row.beneficiaryName}</bdi> : <bdi>{row.agreementReference || referenceLabel(row.id)}</bdi>}
                  {" · "}{t(row.status === "Active" ? "Active" : "Cancelled")}</div>
                {!lines && <bdi>{[row.purchaseCode, row.itemCode, row.itemName].filter(Boolean).join(" · ")}</bdi>}
                {lines && !row.unitId && <bdi>{lines.get(row.purchaseLineId ?? "") ?? t("lineMissing")}</bdi>}
                {row.unitId && <span>{t("unit")} <bdi dir="ltr">{referenceLabel(row.unitId)}</bdi></span>}
                <span>{t(bases.find(value => value === row.basis) ?? "other")} · <bdi>{term ?? t("hidden")}</bdi></span>
                <span className="text-caption text-text-2">{formatDate(row.createdAtUtc, locale)}</span>
                {!lines && row.purchaseId && has("Purchasing.View") &&
                  <Link className="w-fit py-2 font-semibold text-link" href={`/admin/purchases/${row.purchaseId}`}>{t("purchase")}</Link>}
              </div>
              {row.status === "Active" && canManageCommissions(has) &&
                <Button variant="dangerGhost" size="sm" onClick={() => setSelected(row)}>{t("cancelAgreement")}</Button>}
            </li>
          );
        })}
      </ul>
      {page.total > page.pageSize && <Pager info={page} onPage={onPage} />}
      <ConfirmDialog open={!!selected} title={t("cancelAgreement")} body={t("cancelHint")} confirmLabel={t("cancelAgreement")}
        onConfirm={cancel} onClose={() => setSelected(null)} />
    </>
  );
}
