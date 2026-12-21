"use client";

import { useState } from "react";
import { ApiError } from "@mas/api-client";
import { useToast } from "../kit/Toast";
import { useTranslations } from "next-intl";
import { SelectField } from "@/features/admin/kit/SelectField";
import { TextField } from "@/features/admin/kit/TextField";
import type { MoneyAccount } from "../expenses/expenses-api";
import { usePermissions } from "../use-permissions";
import { FormMessage } from "../kit/PageHeader";
import { ReasonDialog } from "./ReasonDialog";
import { RecordPaymentDialog, type PendingPayment } from "./RecordPaymentDialog";
import { setPaymentStatus, waiveDeposit, waivePayment } from "./orders-api";
import {
  canSetPaymentStatus, canTakePayment, canWaiveDeposit, canWaivePayment, SETTABLE_PAYMENT_STATUSES, waiverReasonValid
} from "./order-rules";
import { useOrderAction, type OrderActionProps } from "./use-order-action";
import { BanIcon, CheckIcon, WalletIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";

function PaymentStatusForm(props: OrderActionProps) {
  const { order } = props;
  const t = useTranslations("admin.orders");
  const { submit, run } = useOrderAction(props);
  const [status, setStatus] = useState<(typeof SETTABLE_PAYMENT_STATUSES)[number]>(SETTABLE_PAYMENT_STATUSES.find((value) => value === order.paymentStatus) ?? "Unpaid");
  const [note, setNote] = useState("");

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => setPaymentStatus(order.id, status, note.trim() || null, order.rowVersion), t("payment.status.done"));
      }}
    >
      <h3 className="m-0 text-sm font-bold">{t("payment.status.title")}</h3>
      <SelectField
        label={t("payment.status.label")} name="paymentStatus" value={status} onChange={setStatus} error={submit.errors.fields.paymentStatus}
        options={SETTABLE_PAYMENT_STATUSES.map((value) => ({ value, label: t(`paymentStatuses.${value}`) }))}
      />
      <p className="m-0 text-xs text-text-3">{t("payment.status.hint")}</p>
      <TextField label={t("payment.status.note")} name="statusNote" value={note} onChange={setNote} error={submit.errors.fields.notes} />
      <FormMessage message={submit.errors.general} />
      <Button type="submit" icon={CheckIcon} className="self-start" loading={submit.busy}>{t("payment.status.submit")}</Button>
      {submit.dialog}
    </form>
  );
}

/** Verification and owner-only waivers have separate authorization. */
export function OrderPaymentActions(props: OrderActionProps & { accounts: readonly MoneyAccount[] | null; owner: boolean; isPrimary?: boolean }) {
  const { order, accounts, isPrimary = false } = props;
  const t = useTranslations("admin.orders");
  const { has } = usePermissions();
  const { apply } = useOrderAction(props);
  const [recording, setRecording] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<PendingPayment | null>(null);
  const [waiving, setWaiving] = useState(false);
  const [waivingDeposit, setWaivingDeposit] = useState(false);
  const toast = useToast();
  const take = has("Finance.VerifyPayment") && canTakePayment(order);
  const setStatus = has("Finance.VerifyPayment") && canSetPaymentStatus(order);
  const waive = props.owner && canWaivePayment(order);
  const waiveDepositOnly = props.owner && canWaiveDeposit(order);
  if (!take && !setStatus && !waive && !waiveDepositOnly) return null;

  return (
    <div className="flex flex-col gap-4">
      {take ? (
        <Button
          variant={isPrimary ? "primary" : "secondary"}
          icon={WalletIcon}
          className={isPrimary ? "w-full" : "self-start"}
          onClick={() => setRecording(true)}
        >
          {t("payment.record.button")}
        </Button>
      ) : null}
      {recording && take ? (
        <RecordPaymentDialog
          pending={pendingPayment} setPending={setPendingPayment}
          order={order} accounts={accounts} onUpdated={props.onUpdated} onStale={props.onStale} onClose={() => setRecording(false)}
        />
      ) : null}
      {setStatus ? <PaymentStatusForm {...props} /> : null}
      {waiveDepositOnly || waive ? (
        <details className="rounded-xl border border-border/70 bg-surface-2/50 px-3 py-2">
          <summary className="cursor-pointer select-none text-xs font-semibold text-text-2 hover:text-text">
            {t("payment.waiversTitle")}
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {waiveDepositOnly ? (
              <Button size="sm" icon={BanIcon} onClick={() => setWaivingDeposit(true)}>{t("payment.waiveDeposit.button")}</Button>
            ) : null}
            {waive ? (
              <Button size="sm" icon={BanIcon} onClick={() => setWaiving(true)}>{t("payment.waive.button")}</Button>
            ) : null}
          </div>
        </details>
      ) : null}
      {waiveDepositOnly ? (
        <ReasonDialog
          open={waivingDeposit} title={t("payment.waiveDeposit.title")} body={t("payment.waiveDeposit.body", { amount: order.depositAmount ?? 0 })}
          label={t("payment.waiveDeposit.reason")} field="reason" maxLength={500} valid={waiverReasonValid}
          confirmLabel={t("payment.waiveDeposit.confirm")} success={t("payment.waiveDeposit.done")}
          onClose={() => setWaivingDeposit(false)} onConfirm={(reason, headers) => apply(() => waiveDeposit(order.id, reason, order.rowVersion, headers))}
        />
      ) : null}
      {waive ? (
        <ReasonDialog
          open={waiving} title={t("payment.waive.title")} body={t("payment.waive.body")} label={t("payment.waive.reason")} field="reason"
          maxLength={500} valid={waiverReasonValid} confirmLabel={t("payment.waive.confirm")} success={t("payment.waive.done")}
          onClose={() => setWaiving(false)} onConfirm={(reason, headers) => apply(() => waivePayment(order.id, reason, order.rowVersion, headers), error => {
            if (error instanceof ApiError && error.problem.code === "PAYMENT_ALREADY_COLLECTED") {
              toast(t("payment.collected"), "error");
            }
            return false;
          })}
        />
      ) : null}
    </div>
  );
}
