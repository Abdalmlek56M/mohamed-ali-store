"use client";

import { ApiError } from "@mas/api-client";
import { ContactRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ds/Button";
import { Dialog } from "../kit/Dialog";
import { TextField } from "../kit/TextField";
import { TextAreaField } from "../kit/TextAreaField";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import { canEditOrderContact, contactIssue, contactUpdate, validOrderPhone } from "./order-rules";
import { updateOrderContact } from "./orders-api";
import type { OrderActionProps } from "./use-order-action";

function ContactDialog({ order, onUpdated, onStale, close, governorate }: OrderActionProps & { close: () => void; governorate: string }) {
  const t = useTranslations("admin.orders.contactEdit");
  const customer = useTranslations("checkout.customer");
  const delivery = useTranslations("checkout.fulfillment");
  const toast = useToast();
  // Do not combine a draft with a newer version received by background synchronization.
  const [original] = useState(order);
  const [phone, setPhone] = useState(order.phoneNumber);
  const [same, setSame] = useState(order.phoneHasWhatsApp);
  const [whatsApp, setWhatsApp] = useState(order.whatsAppNumber ?? "");
  const [email, setEmail] = useState(order.customerEmail ?? "");
  const [note, setNote] = useState("");
  const [address, setAddress] = useState({
    area: order.address?.area ?? "", street: order.address?.street ?? "",
    building: order.address?.building ?? "", landmark: order.address?.landmark ?? ""
  });
  const [issue, setIssue] = useState<ReturnType<typeof contactIssue> | null>(null);
  const [busy, setBusy] = useState(false);
  const shipping = order.fulfillmentMethod === "Delivery";
  const invalidPhone = !validOrderPhone(phone);
  const invalidWhatsApp = !same && !!whatsApp.trim() && !validOrderPhone(whatsApp);
  const body = contactUpdate(original, { phone, same, whatsApp, email, note, address });
  const valid = !invalidPhone && !invalidWhatsApp && (!body.address || (!!address.area.trim() && !!address.street.trim()));
  const stale = issue === "locked" || issue === "changed" || issue === "denied";
  async function save() {
    if (!valid || busy || stale) return;
    setBusy(true);
    setIssue(null);
    try {
      const updated = await updateOrderContact(order.id, body);
      onUpdated(updated);
      close();
      toast(t("saved"));
    } catch (error) {
      setIssue(error instanceof ApiError ? contactIssue(error.status, error.problem.code) : "failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open title={t("title")} onClose={() => { if (!busy) close(); }}>
      <form className="flex flex-col gap-3" onSubmit={event => { event.preventDefault(); void save(); }}>
        <p className="m-0 rounded-xl bg-primary-soft p-3 text-small text-text">{t("scope")}</p>
        <fieldset disabled={busy || stale} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <TextField name="phone" type="tel" label={customer("phone")} value={phone} onChange={setPhone} required ltr
            error={invalidPhone ? t("invalidPhone") : null} />
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-small font-semibold">
            <input type="checkbox" checked={same} onChange={e => setSame(e.target.checked)} className="size-5 accent-primary" />
            {customer("whatsApp")}
          </label>
          {!same && <TextField name="whatsApp" label={customer("whatsAppNumber")} type="tel" ltr value={whatsApp}
            onChange={setWhatsApp} error={invalidWhatsApp ? t("invalidPhone") : null} />}
          <TextField name="email" type="email" label={t("email")} value={email} onChange={setEmail} ltr />
          {shipping && (
            <>
              <TextField label={delivery("governorate")} name="governorate" value={governorate} readOnly onChange={() => {}} hint={t("region")} />
              <div className="grid gap-3 sm:grid-cols-2">
                {(["area", "street", "building", "landmark"] as const).map(key => (
                  <TextField key={key} label={delivery(key)} name={key} value={address[key]}
                    onChange={value => setAddress(prev => ({ ...prev, [key]: value }))}
                    required={!!body.address && (key === "area" || key === "street")}
                    maxLength={key === "area" || key === "building" ? 120 : 200} />
                ))}
              </div>
            </>
          )}
          <TextAreaField name="note" label={t("note")} hint={t("noteHint")} value={note} onChange={setNote} maxLength={500} rows={2} />
        </fieldset>
        {issue && <p role="alert" className="m-0 text-small font-semibold text-danger">{t(issue)}</p>}
        {stale ? <Button type="button" onClick={onStale}>{t("reload")}</Button> :
          <Button type="submit" variant="primary" disabled={!valid} loading={busy}>{t("save")}</Button>}
      </form>
    </Dialog>
  );
}

export function EditOrderContact(props: OrderActionProps & { governorate: string }) {
  const { has } = usePermissions();
  const t = useTranslations("admin.orders.contactEdit");
  const [open, setOpen] = useState(false);
  if (!canEditOrderContact(props.order, has("Sales.ApproveOrder"), has("Sales.ViewCustomerContact"))) return null;
  return (
    <>
      <Button variant="outline" iconStart={ContactRound} onClick={() => setOpen(true)}>{t("title")}</Button>
      {open && <ContactDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}
