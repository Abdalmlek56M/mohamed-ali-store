"use client";

import { ArrowLeft, Save, Trash2, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { isConflict } from "@/lib/api/conflict";
import { mediaUrl } from "@/lib/media";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { PasteImageButton } from "../kit/PasteImageButton";
import { useImagePaste } from "../kit/use-image-paste";
import { TextField } from "../kit/TextField";
import { useAdminQuery } from "../kit/use-admin-query";
import { createMedia, listUsages, replaceMedia, trashMedia, updateMedia, type MediaAsset } from "./media-api";
import { acceptedImage, mediaDraft, mediaFieldsByLanguage, mediaIssue } from "./media-rules";

type Props = { initial: MediaAsset | null; onClose: () => void; onRefresh: (reset: boolean) => void };

export function MediaEditor({ initial, onClose, onRefresh }: Props) {
  const t = useTranslations("admin.media");
  const ar = useLocale() === "ar";
  const [asset, setAsset] = useState(initial);
  const [draft, setDraft] = useState(() => mediaDraft(initial));
  const [pending, setPending] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"discard" | "trash" | null>(null);
  const [notice, setNotice] = useState<"conflict" | "failed" | "fileError" | "saved" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(mediaDraft(asset));
  const dirty = changed || !!pending;
  const conflict = notice === "conflict";
  const replacing = !!asset && !!pending;
  const issue = mediaIssue(draft);
  const ready = !!(asset || pending) && dirty && !issue && !busy && !conflict;
  const src = pending?.url ?? (asset ? mediaUrl(asset.storageKey) : null);
  const id = asset?.id;
  const load = useCallback((signal: AbortSignal) => listUsages(id!, signal), [id]);
  const { state, retry } = useAdminQuery(id ? load : null);
  const canTrash = state.status === "ready" && !state.data.some(usage => usage.isPublished);

  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.url); }, [pending]);

  function close() {
    if (busy) return;
    if (dirty) setConfirm("discard");
    else onClose();
  }

  function choose(file: File | undefined) {
    if (!file) return;
    if (!acceptedImage(file)) { setNotice("fileError"); return; }
    setPending({ file, url: URL.createObjectURL(file) });
    setNotice(null);
  }

  const pickingDisabled = busy || conflict || (!!asset && changed);
  const paste = useImagePaste(choose, pickingDisabled);

  function failure(error: unknown) {
    if (isConflict(error)) {
      setNotice("conflict");
      onRefresh(false);
      retry();
    } else setNotice("failed");
  }

  async function save() {
    if (!ready) return;
    setBusy(true);
    try {
      // Replacement changes only the image. Metadata edits are a separate versioned request.
      const next = asset
        ? pending ? await replaceMedia(asset, pending.file) : await updateMedia(asset, draft)
        : await createMedia(pending!.file, draft);
      setAsset(next);
      setDraft(mediaDraft(next));
      setPending(null);
      setNotice("saved");
      onRefresh(!asset);
      retry();
    } catch (error) { failure(error); }
    finally { setBusy(false); }
  }

  async function confirmed() {
    if (confirm === "discard") { onClose(); return; }
    if (!asset || !canTrash || busy || dirty || conflict) return;
    setBusy(true);
    try {
      await trashMedia(asset);
      onRefresh(true);
      onClose();
    } catch (error) { failure(error); }
    finally { setBusy(false); }
  }

  return (
    <Drawer open wide guardEscape onClose={close} title={t(asset ? "edit" : "new")} footer={
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        {notice && <p role={notice === "saved" ? "status" : "alert"} className="m-0 w-full text-small">{t(notice)}</p>}
        <Button variant="ghost" iconEnd={ArrowLeft} flipIconEnd onClick={close} disabled={busy}>{t("back")}</Button>
        <Button iconStart={Save} loading={busy} disabled={!ready} onClick={() => void save()}>{t(replacing ? "replace" : "save")}</Button>
      </div>
    }>
      <div className="flex flex-col gap-4">
        <div {...paste} className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3">
          {src && (
            // eslint-disable-next-line @next/next/no-img-element -- API storage key or a temporary local preview URL
            <img key={src} src={src} alt={ar ? draft.altAr || draft.altEn : draft.altEn || draft.altAr}
              className="h-44 w-full rounded-xl object-contain" />
          )}
          {asset && !pending && <bdi dir="ltr" className="text-caption text-text-2">{asset.width} × {asset.height}</bdi>}
          <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={event => {
            choose(event.target.files?.[0]); event.target.value = "";
          }} />
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" iconStart={Upload} disabled={pickingDisabled}
              onClick={() => input.current?.click()}>{t(asset ? "pickReplace" : "pick")}</Button>
            <PasteImageButton onImage={choose} disabled={pickingDisabled} />
            {pending && <Button variant="ghost" disabled={busy || conflict} onClick={() => { setPending(null); setNotice(null); }}>{t("undo")}</Button>}
          </div>
          <p className="m-0 text-center text-caption text-text-2">{t(replacing ? "replaceHint" : asset && changed ? "saveFirst" : "fileHint")}</p>
        </div>
        {asset && (
          <section className="flex flex-col gap-2 text-small">
            <h3 className="m-0 font-semibold">{t("usages")}</h3>
            {state.status === "loading" ? t("loading") : state.status === "error" ? (
              <Button variant="outline" onClick={retry}>{t("retry")}</Button>
            ) : state.data.length ? (
              <ul className="m-0 max-h-36 overflow-y-auto ps-5">
                {state.data.map(usage => <li key={usage.referenceType + usage.referenceId} className="[overflow-wrap:anywhere]">
                  <bdi>{usage.referenceTitle}</bdi> · {t(usage.isPublished ? "published" : "draft")}
                </li>)}
              </ul>
            ) : t("unused")}
          </section>
        )}
        <p className="m-0 text-small text-text-2">{t("required")}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {mediaFieldsByLanguage.flatMap(([arabic, english, max]) => (ar ? [arabic, english] : [english, arabic]).map(key => (
            <TextField key={key} name={key} label={t(key)} dir={key === arabic ? "rtl" : "ltr"} maxLength={max}
              value={draft[key]} disabled={busy || replacing} readOnly={conflict}
              onChange={value => { setDraft({ ...draft, [key]: value }); setNotice(null); }} />
          )))}
        </div>
        <TextField label={t("tags")} name="tags" value={draft.tags} hint={t("tagHint")} disabled={busy || replacing} readOnly={conflict}
          onChange={tags => { setDraft({ ...draft, tags }); setNotice(null); }} />
        {issue && dirty && <p className="m-0 text-small text-danger" role="status">{t(issue)}</p>}
        {asset && (canTrash ? (
          <Button variant="ghost" iconStart={Trash2} disabled={busy || dirty || conflict} onClick={() => setConfirm("trash")}>{t("trash")}</Button>
        ) : state.status === "ready" && <p className="m-0 text-small text-text-2">{t("inUse")}</p>)}
      </div>
      <ConfirmDialog open={confirm !== null} danger title={t(confirm === "trash" ? "trashTitle" : "discardTitle")}
        confirmLabel={t(confirm === "trash" ? "trash" : "discard")} onClose={() => setConfirm(null)} onConfirm={confirmed} />
    </Drawer>
  );
}
