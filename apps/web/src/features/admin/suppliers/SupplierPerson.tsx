"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Link2, Link2Off } from "lucide-react";
import { Button } from "@/components/ds/Button";
import { isConflict } from "@/lib/api/conflict";
import { Dialog } from "../kit/Dialog";
import { ErrorPanel } from "../kit/LoadState";
import { useAdminQuery } from "../kit/use-admin-query";
import { useSubmit } from "../kit/use-submit";
import { linkPerson, personCandidates, unlinkPerson, type SupplierProfile } from "./suppliers-api";

type Props = { seller: SupplierProfile["seller"]; onChanged: () => void };

export function SupplierPerson({ seller, onChanged }: Props) {
  const t = useTranslations("admin.suppliers.person");
  const [open, setOpen] = useState(false);
  const linked = !!seller.personId;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
      <span className="inline-flex items-center gap-2 text-small text-text-2">
        {linked ? <Link2 className="size-4" aria-hidden="true" /> : <Link2Off className="size-4" aria-hidden="true" />}
        {t(linked ? "linked" : "unlinked")}
      </span>
      <Button variant="outline" onClick={() => setOpen(true)}>{t(linked ? "manage" : "review")}</Button>
      {open && <ReviewPerson seller={seller} onChanged={onChanged} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ReviewPerson({ seller, onChanged, onClose }: Props & { onClose: () => void }) {
  const t = useTranslations("admin.suppliers.person");
  const submit = useSubmit();
  const [selection, select] = useState("");
  const [unlink, setUnlink] = useState(false);
  const linked = !!seller.personId;
  const load = useCallback((signal: AbortSignal) => personCandidates(seller.id, linked, signal), [seller.id, linked]);
  const { state, retry } = useAdminQuery(load);
  const item = state.status === "ready" ? state.data : undefined;
  const stale = !item || item.sellerRowVersion !== seller.rowVersion || (item.linkedPersonId ?? null) !== (seller.personId ?? null);
  const candidate = item?.candidates.find(row => row.personId === selection && row.isActive);
  const allowed = !stale && (linked ? unlink : !!candidate || selection === "new");
  const message = item?.classification === "ExactPhoneSingleMatch" ? "single"
    : item?.classification === "AmbiguousSharedPhone" ? "multiple"
    : item?.classification === "NameOnlyCandidate" ? "name" : "none";

  async function save() {
    if (!allowed || submit.busy) return;
    await submit.run(async () => {
      try {
        if (linked) await unlinkPerson(seller);
        else await linkPerson(seller, candidate?.personId ?? null);
      } catch (error) {
        if (isConflict(error)) onChanged();
        throw error;
      }
      onClose();
      onChanged();
    }, t("done"));
  }

  return (
    <Dialog open title={t("title")} onClose={() => { if (!submit.busy) onClose(); }}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-surface-2 p-3 font-semibold">
          <bdi>{seller.name}</bdi><bdi dir="ltr">{seller.phone}</bdi>
        </div>
        {state.status === "loading" ? <p role="status">{t("loading")}</p>
          : state.status === "error" ? <ErrorPanel message={t("failed")} retryLabel={t("reload")} onRetry={retry} />
          : stale ? <><p role="alert">{t("stale")}</p><Button onClick={onChanged}>{t("reload")}</Button></> : (
            <>
              {!linked && <p className="m-0 leading-relaxed text-text-2">{t("intro")} {t(message)}</p>}
              {item.candidates.map(row => (
                <label key={row.personId} className="flex min-h-11 items-center gap-3 rounded-xl border border-border p-3 has-checked:border-primary has-checked:bg-primary-soft">
                  {!linked && <input type="radio" name="person" className="size-4 accent-primary" disabled={!row.isActive || submit.busy}
                    checked={row.personId === selection} onChange={() => select(row.personId)} />}
                  <span className="flex min-w-0 flex-1 flex-col gap-1 [overflow-wrap:anywhere]">
                    <bdi className="font-semibold">{row.fullName}</bdi>
                    <span className="text-caption text-text-2"><bdi>{row.personCode}</bdi>{row.phoneNumber && <> · <bdi dir="ltr">{row.phoneNumber}</bdi></>}</span>
                    <span className="text-caption">{[row.isCustomer && t("customer"), row.isSupplier && t("supplier"), row.isEmployee && t("employee"), !row.isActive && t("inactive")].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
              ))}
              {!linked && (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border p-3">
                  <input type="radio" className="size-4 accent-primary" name="person" disabled={submit.busy}
                    checked={selection === "new"} onChange={() => select("new")} />{t("create")}
                </label>
              )}
              {unlink && <p className="m-0 text-text-2">{t("unlinkBody")}</p>}
              {submit.errors.general && <p role="alert" className="text-danger">{submit.errors.general}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" disabled={submit.busy} onClick={onClose}>{t("cancel")}</Button>
                {linked && !unlink ? <Button variant="outline" onClick={() => setUnlink(true)}>{t("unlink")}</Button>
                  : <Button disabled={!allowed} loading={submit.busy} onClick={() => void save()}>{t(unlink ? "confirm" : "link")}</Button>}
              </div>
            </>
          )}
        {submit.dialog}
      </div>
    </Dialog>
  );
}
