"use client";

import { useTranslations } from "next-intl";
import { fetchAccounts } from "../accounts/accounts-api";
import { useAdminQuery } from "../kit/use-admin-query";
import { SelectField } from "../kit/SelectField";
import { usePermissions } from "../use-permissions";
import { Button } from "../kit/Button";

export function DisbursementAccount({ method, value, onChange }: {
  method: string; value: string; onChange: (id: string) => void;
}) {
  const t = useTranslations("admin.purchases.sellerPayment");
  const { has } = usePermissions();
  const visible = has("Finance.ViewVaults");
  const { state, retry } = useAdminQuery(visible ? fetchAccounts : null);
  if (!visible) return null;
  if (state.status === "error") return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-small text-danger">
      {t("accountError")}<Button onClick={retry}>{t("retry")}</Button>
    </div>
  );
  const kind = method === "CashAndTradeIn" ? "Cash" : method;
  const accounts = state.status === "ready" ? state.data.filter(a => a.isActive && a.kind === kind) : [];
  const options = accounts.map(a => ({ value: a.id, label: a.name }));
  return (
    <SelectField name="moneyAccountId" label={t("account")} value={value} onChange={onChange}
      disabled={state.status === "loading"}
      options={[
        { value: "", label: t(state.status === "loading" ? "accountLoading" : "defaultAccount") },
        ...options,
        ...(value && !options.some(o => o.value === value) ? [{ value, label: t("accountMissing"), disabled: true }] : [])
      ]} />
  );
}
