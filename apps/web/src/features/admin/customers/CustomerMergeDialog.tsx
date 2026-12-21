"use client";

import { ApiError } from "@mas/api-client";
import { GitMerge, UserCheck, UserMinus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { ICON_STROKE } from "@/components/ds/variants";
import { SearchBox } from "../kit/FilterBar";
import { isStepUpRequired } from "../kit/form-errors";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { Pager } from "../kit/Pager";
import { useStepUp } from "../kit/StepUpDialog";
import { useToast } from "../kit/Toast";
import { useAdminQuery } from "../kit/use-admin-query";
import { canConfirmCustomerMerge, customerMergeProblem } from "./customer-rules";
import { fetchCustomers, mergeCustomer, type CustomerProfile, type CustomerRow } from "./customers-api";

type AccountIdentity = Pick<CustomerRow["customer"], "id" | "name" | "email" | "phone" | "personCode">;

function Identity({ account }: { account: AccountIdentity }) {
  return (
    <span className="grid min-w-0 gap-0.5 [overflow-wrap:anywhere]">
      <bdi className="font-semibold text-text">{account.name}</bdi>
      <bdi dir="ltr" className="text-small text-text-2">{account.email}</bdi>
      <span className="flex flex-wrap gap-x-2 font-mono text-caption text-text-2">
        <bdi dir="ltr">{account.personCode}</bdi>
        {account.phone ? <bdi dir="ltr">{account.phone}</bdi> : null}
      </span>
    </span>
  );
}

export function CustomerMergeDialog({ target, onClose, onMerged }: {
  target: AccountIdentity;
  onClose: () => void;
  onMerged: (profile: CustomerProfile) => void;
}) {
  const t = useTranslations("admin.customers.merge");
  const kit = useTranslations("admin.kit");
  const stepUp = useStepUp();
  const toast = useToast();
  const [search, setSearch] = useState({ text: "", page: 1 });
  const [source, setSource] = useState<AccountIdentity | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReturnType<typeof customerMergeProblem> | null>(null);
  const locked = useRef(false);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const request = useCallback((signal: AbortSignal) => fetchCustomers({ search: search.text, page: search.page }, signal), [search]);
  const { state, retry } = useAdminQuery(search.text && !source ? request : null);
  const results = state.status === "ready" ? state.data.items.map((row) => row.customer).filter((account) => account.id !== target.id) : [];
  const canConfirm = canConfirmCustomerMerge(target.id, source?.id, acknowledged);

  useEffect(() => { stageHeading.current?.focus(); }, [source]);

  function choose(account: AccountIdentity | null) {
    setAcknowledged(false);
    setProblem(null);
    setSource(account);
  }

  function confirm() {
    if (!source || !canConfirm || locked.current) return;
    stepUp.confirm(async (headers) => {
      if (locked.current) return;
      locked.current = true;
      setBusy(true);
      setProblem(null);
      try {
        const profile = await mergeCustomer(target.id, source.id, headers);
        toast(t("saved"));
        onMerged(profile);
      } catch (error) {
        if (isStepUpRequired(error)) throw error;
        setProblem(customerMergeProblem(error instanceof ApiError ? error.problem.code : undefined));
      } finally {
        locked.current = false;
        setBusy(false);
      }
    });
  }

  const close = () => { if (!locked.current) onClose(); };
  return (
    <>
      <Dialog open title={t("title")} description={t("intro")} onClose={close} size="lg"
        footer={<>
          <Button variant="outline" disabled={busy} onClick={close}>{kit("cancel")}</Button>
          {source ? <Button variant="danger" iconStart={GitMerge} loading={busy} disabled={!canConfirm} onClick={confirm}>{t("continue")}</Button> : null}
        </>}>
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 rounded-xl border border-primary/25 bg-primary-soft p-3">
              <h3 className="mb-2 flex items-center gap-2 text-body font-bold text-link">
                <UserCheck className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                {t("target")}
              </h3>
              <Identity account={target} />
            </div>
            {source ? (
              <div className="min-w-0 rounded-xl border border-danger/25 bg-danger-soft p-3">
                <h3 ref={stageHeading} tabIndex={-1} className="mb-2 flex items-center gap-2 text-body font-bold text-danger">
                  <UserMinus className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  {t("source")}
                </h3>
                <Identity account={source} />
              </div>
            ) : null}
          </div>
          {source ? (
            <>
              <Alert tone="warning">{t("consequences")}</Alert>
              <label className="flex min-h-11 items-start gap-2 text-small font-medium text-text">
                <input type="checkbox" checked={acknowledged} disabled={busy} onChange={(event) => setAcknowledged(event.target.checked)}
                  className="mt-0.5 size-5 shrink-0 accent-primary" />
                {t("acknowledge")}
              </label>
              {problem ? <Alert tone="danger">{t(`errors.${problem}`)}</Alert> : null}
              <Button variant="outline" disabled={busy} className="justify-self-start" onClick={() => choose(null)}>{t("change")}</Button>
            </>
          ) : (
            <div className="grid gap-3">
              <h3 ref={stageHeading} tabIndex={-1} className="font-display text-h4 font-bold text-text">{t("choose")}</h3>
              <SearchBox label={t("search")} value={search.text} onChange={(text) => setSearch({ text, page: 1 })} fill />
              {search.text && state.status === "loading" ? <LoadingCard className="h-20" label={t("loading")} /> : null}
              {search.text && state.status === "error" ? <ErrorPanel message={t("searchFailed")} retryLabel={kit("retry")} onRetry={retry} /> : null}
              {state.status === "ready" ? (
                <>
                  {results.length ? (
                    <ul className="grid gap-2">
                      {results.map((account) => (
                        <li key={account.id}>
                          <button type="button" onClick={() => choose(account)}
                            className="block w-full min-w-0 rounded-xl border border-border bg-surface px-3 py-2 text-start hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-focus">
                            <Identity account={account} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p role="status">{t("empty")}</p>}
                  <Pager info={state.data} onPage={(page) => setSearch({ ...search, page })} />
                </>
              ) : null}
            </div>
          )}
        </div>
      </Dialog>
      {stepUp.dialog}
    </>
  );
}
