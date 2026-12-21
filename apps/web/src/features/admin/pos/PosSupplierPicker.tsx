import { Check, Search, Truck, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ds/Button";
import { ICON_STROKE } from "@/components/ds/variants";
import { fieldClass } from "../kit/TextField";
import { searchSuppliers, type PosSupplier } from "./pos-api";
import { posSupplierSearchTerm } from "./pos-supplier-rules";

type SearchResult =
  | { status: "idle" | "busy" | "failed" }
  | { status: "done"; suppliers: PosSupplier[] };

export function PosSupplierPicker({ supplier, onPick }: {
  supplier?: PosSupplier;
  onPick: (supplier?: PosSupplier) => void;
}) {
  const t = useTranslations("admin.pos.customer.supplier");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const selection = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<SearchResult>({ status: "idle" });
  const term = posSupplierSearchTerm(value);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (supplier && open) selection.current?.focus();
    else if (open) input.current?.focus();
  }, [open, supplier]);

  function change(next: string) {
    request.current?.abort();
    setValue(next);
    setResult({ status: "idle" });
  }

  async function find() {
    if (!term || result.status === "busy") return;
    const controller = new AbortController();
    request.current = controller;
    setResult({ status: "busy" });
    try {
      const suppliers = await searchSuppliers(term, controller.signal);
      if (!controller.signal.aborted) setResult({ status: "done", suppliers });
    } catch {
      if (!controller.signal.aborted) setResult({ status: "failed" });
    }
  }

  if (supplier) {
    return (
      <div ref={selection} tabIndex={-1}
        className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary-soft p-3.5 focus-visible:outline-2 focus-visible:outline-focus">
        <div className="flex min-w-0 items-start gap-2.5" role="status">
          <Truck className="mt-0.5 size-5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <div className="min-w-0">
            <p className="m-0 text-caption font-semibold text-text-2">{t("selected")}</p>
            <b className="block break-words text-body" dir="auto">{supplier.name}</b>
            <bdi className="font-price text-caption text-text-2">{supplier.phone}</bdi>
          </div>
        </div>
        <Button variant="outline" iconStart={X} onClick={() => { setOpen(true); onPick(undefined); }}>{t("remove")}</Button>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      <Button variant="outline" iconStart={Truck} aria-controls={id} aria-expanded={open}
        onClick={() => { setOpen(!open); change(""); }}>
        {t("open")}
      </Button>
      <div id={id} hidden={!open} className="w-full min-w-0 rounded-xl border border-border bg-surface-2 p-3.5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="text-caption font-semibold text-text-2">{t("query")}</span>
              <input ref={input} type="search" autoComplete="off" enterKeyHint="search" maxLength={100}
                className={fieldClass} value={value} onChange={(event) => change(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  void find();
                }} />
            </label>
            <Button variant="outline" iconStart={Search} disabled={!term || result.status === "busy"} onClick={() => void find()}>
              {t("search")}
            </Button>
          </div>
          {result.status === "busy" ? <p className="m-0 text-body text-text-2" role="status">{t("finding")}</p> : null}
          {result.status === "failed" ? <p className="m-0 text-body text-danger" role="alert">{t("failed")}</p> : null}
          {result.status === "done" && result.suppliers.length === 0 ? <p className="m-0 text-body text-text-2" role="status">{t("empty")}</p> : null}
          {result.status === "done" && result.suppliers.length > 0 ? (
            <ul aria-label={t("results")} className="m-0 flex list-none flex-col gap-2 p-0">
              {result.suppliers.map((match) => (
                <li key={match.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-surface p-3">
                  <div className="min-w-0">
                    <b className="block break-words text-body" dir="auto">{match.name}</b>
                    <bdi className="font-price text-caption text-text-2">{match.phone}</bdi>
                  </div>
                  <Button variant="outline" iconStart={Check} aria-label={t("pickNamed", { name: match.name, phone: match.phone })}
                    onClick={() => { change(""); onPick(match); }}>{t("pick")}</Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
