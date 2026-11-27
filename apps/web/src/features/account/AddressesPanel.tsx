"use client";

import { Check, MapPin, Pencil, Phone, Plus, Trash2, User } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap, type Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { useSession } from "@/features/auth/use-session";
import { OrderFact, OrderFacts } from "@/features/tracking/OrderSection";
import { browserApi } from "@/lib/api/browser";
import { useLoad } from "@/lib/hooks/use-load";
import { localizedName } from "@/lib/localized-name";
import { fetchAddresses } from "./account-api";
import { AddressFormView } from "./AddressFormView";
import { addressLine, emptyAddressForm, formFromAddress, toAddressRequest, toUpdateRequest, type AddressForm, type GovernorateOption } from "./address-form";
import { ListEmpty, LoadBoundary } from "./LoadBoundary";
import { PageHeader } from "./PageHeader";

type Address = Schemas["CustomerAddressView"];
type Editing = { kind: "new" } | { kind: "edit"; address: Address } | null;

interface AddressCardProps {
  address: Address;
  governorates: readonly GovernorateOption[];
  busy: boolean;
  onEdit: () => void;
  onDefault: () => void;
  onDelete: () => void;
}

function AddressCard({ address, governorates, busy, onEdit, onDefault, onDelete }: AddressCardProps) {
  const t = useTranslations("account.addresses");
  const locale = useLocale();
  const governorate = governorates.find((entry) => entry.name === address.governorate) ?? { name: address.governorate, nameEn: null };
  const line = addressLine(address, { floor: t("floorShort"), apartment: t("apartmentShort") }, locale, localizedName(governorate, locale));

  return (
    <li className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 md:p-5">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-link">
          <MapPin className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h3 dir="auto" className="min-w-0 truncate font-display text-h4 text-text [unicode-bidi:isolate]">{address.label}</h3>
          {address.isDefault ? <Badge tone="success" icon={Check}>{t("default")}</Badge> : null}
        </div>
      </div>
      <OrderFacts>
        <OrderFact label={t("recipientName")}>
          <span className="inline-flex items-center gap-2"><User className="size-4 text-text-3" aria-hidden="true" /><span dir="auto">{address.recipientName}</span></span>
        </OrderFact>
        <OrderFact label={t("phone")}>
          <span className="inline-flex items-center gap-2"><Phone className="size-4 text-text-3" aria-hidden="true" /><bdi dir="ltr" className="font-price tabular-nums">{address.phoneNumber}</bdi></span>
        </OrderFact>
        <OrderFact label={t("address")} wide>
          <span dir="auto">{line}</span>
        </OrderFact>
      </OrderFacts>
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button variant="outline" size="sm" iconStart={Pencil} onClick={onEdit}>{t("edit")}</Button>
        {address.isDefault ? null : (
          <Button variant="outline" size="sm" iconStart={Check} disabled={busy} onClick={onDefault}>{t("setDefault")}</Button>
        )}
        <Button variant="ghost" size="sm" iconStart={Trash2} className="text-danger" onClick={onDelete}>{t("delete")}</Button>
      </div>
    </li>
  );
}

/** "Addresses": saved delivery addresses; add and edit in a dialog (a drawer on phones), delete after a confirmation, pick the default one. */
export function AddressesPanel({ governorates }: { governorates: readonly GovernorateOption[] }) {
  const t = useTranslations("account.addresses");
  const session = useSession();
  const { state, reload } = useLoad(fetchAddresses);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const user = session.status === "signedIn" ? session.user : null;

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setFailed(false);
    try {
      await action();
      reload();
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(form: AddressForm) {
    const api = browserApi();
    const current = editing;
    const done = await run(() =>
      current?.kind === "edit"
        ? unwrap(api.PUT("/api/v1/identity/addresses/{id}", { params: { path: { id: current.address.id } }, body: toUpdateRequest(form, current.address.rowVersion) }))
        : unwrap(api.POST("/api/v1/identity/addresses", { body: toAddressRequest(form) }))
    );
    if (done) setEditing(null);
  }

  const makeDefault = (address: Address) =>
    run(() => unwrap(browserApi().PUT("/api/v1/identity/addresses/{id}", {
      params: { path: { id: address.id } },
      body: toUpdateRequest({ ...formFromAddress(address), isDefault: true }, address.rowVersion)
    })));

  async function remove(address: Address) {
    await run(() => unwrap(browserApi().DELETE("/api/v1/identity/addresses/{id}", { params: { path: { id: address.id }, query: { rowVersion: address.rowVersion } } })));
    setDeleting(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} action={<Button iconStart={Plus} onClick={() => { setFailed(false); setEditing({ kind: "new" }); }}>{t("add")}</Button>} />
      {failed && !editing ? <Alert tone="danger">{t("actionFailed")}</Alert> : null}
      {editing ? (
        <AddressFormView
          key={editing.kind === "edit" ? editing.address.id : "new"}
          editing={editing.kind === "edit"}
          initial={editing.kind === "edit" ? formFromAddress(editing.address) : emptyAddressForm({ name: user?.fullName ?? "", phone: user?.phoneNumber ?? "" }, false)}
          governorates={governorates} busy={busy} failed={failed}
          onSubmit={(form) => void save(form)} onCancel={() => { setEditing(null); setFailed(false); }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && void remove(deleting)}
        busy={busy}
        title={t("deleteTitle")}
        description={t("deleteText", { label: deleting?.label ?? "" })}
        confirmLabel={t("delete")}
      />
      <LoadBoundary state={state} reload={reload}>
        {(addresses) =>
          addresses.length === 0 ? (
            <ListEmpty icon={MapPin} message={t("empty")} hint={t("emptyHint")} />
          ) : (
            <ul className="grid gap-3 xl:grid-cols-2">
              {addresses.map((address) => (
                <AddressCard
                  key={address.id} address={address} governorates={governorates} busy={busy}
                  onEdit={() => { setFailed(false); setEditing({ kind: "edit", address }); }}
                  onDefault={() => void makeDefault(address)} onDelete={() => setDeleting(address)}
                />
              ))}
            </ul>
          )
        }
      </LoadBoundary>
    </div>
  );
}
