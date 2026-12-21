"use client";

import { Banknote } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { useLoad } from "@/lib/hooks/use-load";
import { Dialog } from "../kit/Dialog";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { fetchPickupCashAccounts } from "./orders-api";
import { RecordPaymentDialog, type PendingPayment } from "./RecordPaymentDialog";
import type { OrderActionProps } from "./use-order-action";

type Props = OrderActionProps & {
  pending: PendingPayment | null;
  setPending: (payment: PendingPayment | null) => void;
  onClose: () => void;
};

function CashDialog(props: Props) {
  const t = useTranslations("admin.orders");
  const { state, reload } = useLoad(fetchPickupCashAccounts);
  if (state.status === "ready" && (state.data.length > 0 || props.pending)) {
    return <RecordPaymentDialog {...props} accounts={null} cashAccounts={state.data} />;
  }
  return (
    <Dialog open title={t("payment.record.pickup")} onClose={props.onClose}>
      {state.status === "loading" ? <LoadingCard className="h-24" label={t("loading")} /> :
        <ErrorPanel message={t(state.status === "error" ? "payment.record.cashFailed" : "payment.record.cashUnavailable")}
          retryLabel={t("detail.retry")} onRetry={reload} />}
    </Dialog>
  );
}

/** Load drawer names only on demand. Never pass vault balances to this form. */
export function PickupCash(props: OrderActionProps) {
  const t = useTranslations("admin.orders.payment.record");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<PendingPayment | null>(null);
  return (
    <>
      <Button variant="outline" iconStart={Banknote} onClick={() => setOpen(true)}>{t("pickup")}</Button>
      {open && <CashDialog {...props} pending={pending} setPending={setPending} onClose={() => setOpen(false)} />}
    </>
  );
}
