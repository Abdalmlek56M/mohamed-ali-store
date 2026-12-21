"use client";

import { Banknote, Building2, Smartphone, Zap, type LucideIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { DocumentIcon, PencilIcon, PlusIcon, SwapIcon, TrashIcon } from "@/components/ds/icons";
import { isStepUpRequired, toFormErrors } from "../kit/form-errors";
import { useStepUp } from "../kit/StepUpDialog";
import { useLoad } from "@/lib/hooks/use-load";
import { formatEgp } from "@/lib/format";
import { Button, IconButton } from "../kit/Button";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { PageHeader } from "../kit/PageHeader";
import { SectionCard } from "../kit/SectionCard";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import { cairoToday } from "../dashboard/dashboard-rules";
import { AccountDialog } from "./AccountDialog";
import { AccountStatementSheet } from "./AccountStatementSheet";
import { TransferDialog } from "./TransferDialog";
import { activeBalance } from "./account-rules";
import { deleteAccount, fetchAccounts, type MoneyAccount } from "./accounts-api";
import { Badge } from "@/components/ds/Badge";

const KIND_ICON: Record<string, LucideIcon> = {
  Cash: Banknote,
  InstaPay: Zap,
  Wallet: Smartphone,
  BankTransfer: Building2
};

/** ADM-Accounts: the payment channels (Cash, InstaPay, E-Wallet, Bank Account) with balances; add, edit, delete or switch off. */
export function Accounts() {
  const t = useTranslations("admin.accounts");
  const locale = useLocale();
  const toast = useToast();
  const stepUp = useStepUp();
  const { has } = usePermissions();
  const canManage = has("Finance.Disburse");
  const { state, reload } = useLoad(useCallback(() => fetchAccounts(), []), "orders");
  const [editing, setEditing] = useState<MoneyAccount | "new" | null>(null);
  const [deleting, setDeleting] = useState<MoneyAccount | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [statementOf, setStatementOf] = useState<MoneyAccount | null>(null);
  const [today] = useState(() => cairoToday(new Date()));

  async function remove(account: MoneyAccount) {
    stepUp.confirm(async (headers) => {
      try {
        await deleteAccount(account.id, headers);
        toast(t("deleted"));
        reload();
      } catch (error) {
        if (isStepUpRequired(error)) throw error;
        toast(toFormErrors(error, t("deleteFailed")).general ?? t("deleteFailed"), "error");
      }
    });
  }

  const columns: Column<MoneyAccount>[] = [
    {
      key: "name",
      header: t("name"),
      cell: (account) => {
        const KindIcon = KIND_ICON[account.kind] ?? Banknote;
        return (
          <span className="inline-flex max-w-full items-start gap-2.5">
            <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft/70 text-link">
              <KindIcon className="size-4" strokeWidth={ICON_STROKE} />
            </span>
            <bdi className="min-w-0 self-center wrap-anywhere font-semibold text-text">{account.name}</bdi>
          </span>
        );
      }
    },
    { key: "kind", header: t("kind"), cell: (account) => <span className="text-text-2">{t(`kinds.${account.kind as "Cash"}`)}</span> },
    { key: "balance", header: t("balance"), align: "end", cell: (account) => <span className="whitespace-nowrap font-price font-bold tabular-nums text-text">{formatEgp(account.balance, locale)}</span> },
    {
      key: "status", header: t("status"),
      cell: (account) => <Badge tone={account.isActive ? "success" : "neutral"}>{t(account.isActive ? "on" : "off")}</Badge>
    },
    actionsColumn((account) => (
      <span className="flex items-center gap-1">
        <IconButton icon={DocumentIcon} size="sm" label={t("statement.open", { name: account.name })} onClick={() => setStatementOf(account)} />
        {canManage ? <IconButton icon={PencilIcon} size="sm" label={t("edit", { name: account.name })} onClick={() => setEditing(account)} /> : null}
        {canManage ? <IconButton icon={TrashIcon} size="sm" variant="dangerGhost" label={t("delete", { name: account.name })} onClick={() => setDeleting(account)} /> : null}
      </span>
    ))
  ];

  const accounts = state.status === "ready" ? state.data : [];
  const usable = accounts.filter((account) => account.isActive);

  return (
    <>
      <PageHeader title={t("title")} />
      <SectionCard
        title={t("listTitle")}
        actions={canManage ? (
          <>
            <Button icon={SwapIcon} disabled={usable.length < 2} onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              setTransferring(true);
            }}>{t("transfer.open")}</Button>
            <Button variant="primary" icon={PlusIcon} onClick={() => setEditing("new")}>{t("add")}</Button>
          </>
        ) : null}
      >
        <p className="m-0 text-small text-text-2">{t("hint")}</p>
        <DataTable label={t("title")} columns={columns} state={state} onRetry={reload} rowKey={(account) => account.id} empty={t("empty")} onRowClick={setStatementOf} />
        {accounts.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2/80 px-4 py-3">
            <span className="text-small font-medium text-text-2">{t("total")}</span>
            <strong dir="ltr" className="font-price text-h3 font-bold tabular-nums text-text">{formatEgp(activeBalance(accounts), locale)}</strong>
          </div>
        ) : null}
      </SectionCard>
      {editing ? (
        <AccountDialog account={editing === "new" ? null : editing} onSaved={reload} onStale={reload} onClose={() => setEditing(null)} />
      ) : null}
      {transferring ? <TransferDialog accounts={usable} today={today} onDone={reload} onClose={() => setTransferring(false)} /> : null}
      <AccountStatementSheet account={statementOf} onClose={() => setStatementOf(null)} />
      <ConfirmDialog
        open={deleting !== null} title={t("deleteTitle", { name: deleting?.name ?? "" })} body={t("deleteBody")} confirmLabel={t("deleteConfirm")} danger
        onClose={() => setDeleting(null)} onConfirm={() => (deleting ? remove(deleting) : Promise.resolve())}
      />
      {stepUp.dialog}
    </>
  );
}
