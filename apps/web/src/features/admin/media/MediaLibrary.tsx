"use client";

import { Images, Plus, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { mediaUrl } from "@/lib/media";
import { Pager } from "../kit/Pager";
import { TextField } from "../kit/TextField";
import { useAdminQuery } from "../kit/use-admin-query";
import { usePermissions } from "../use-permissions";
import { MediaEditor } from "./MediaEditor";
import { listMedia, type MediaAsset } from "./media-api";

export function MediaLibrary() {
  const { has } = usePermissions();
  const [open, setOpen] = useState(false);
  const t = useTranslations("admin.media");
  if (!has("Catalog.ManageMedia")) return null;
  return (
    <>
      <Button size="sm" variant="outline" iconStart={Images} onClick={() => setOpen(true)}>{t("title")}</Button>
      {open && <Drawer wide open onClose={() => setOpen(false)} title={t("title")}><MediaBrowser /></Drawer>}
    </>
  );
}

export function MediaBrowser({ onPick }: { onPick?: (asset: MediaAsset) => void }) {
  const t = useTranslations("admin.media");
  const ar = useLocale() === "ar";
  const [editing, setEditing] = useState<MediaAsset | null | undefined>();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useDebouncedValue(search.trim(), 250);
  const request = useCallback((signal: AbortSignal) => listMedia(query, page, signal), [query, page]);
  const { state, retry } = useAdminQuery(query === search.trim() ? request : null);
  const result = state.status === "ready" ? state.data : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField label={t("search")} name="mediaSearch" startIcon={Search} type="search" value={search}
            onChange={value => { setSearch(value); setPage(1); }} />
        </div>
        <Button iconStart={Plus} onClick={() => setEditing(null)}>{t("new")}</Button>
      </div>
      <p className="m-0 text-small text-text-2">{t(onPick ? "copyHint" : "scope")}</p>
      {state.status === "loading" && <p role="status">{t("loading")}</p>}
      {state.status === "error" && <div role="alert">{t("failed")} <Button variant="outline" onClick={retry}>{t("retry")}</Button></div>}
      {result && (
        <>
          {result.items.length ? (
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(136px,100%),1fr))] gap-3 p-0">
              {result.items.map(asset => (
                <li key={asset.id} className="min-w-0">
                  <button type="button" onClick={() => onPick ? onPick(asset) : setEditing(asset)}
                    className="w-full rounded-2xl border border-border bg-surface p-2 text-start transition-colors hover:border-primary focus-visible:outline-focus">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the API generates thumbnails */}
                    <img loading="lazy" className="h-28 w-full rounded-xl bg-surface-2 object-contain"
                      src={mediaUrl(asset.thumbnailStorageKey || asset.storageKey)} alt="" />
                    <bdi className="mt-2 block truncate text-small font-semibold">{ar ? asset.titleAr : asset.titleEn}</bdi>
                    <bdi className="text-caption text-text-2" dir="ltr">{asset.width} × {asset.height}</bdi>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p role="status" className="rounded-2xl bg-surface-2 p-6 text-center text-small">{t(query ? "noResults" : "empty")}</p>}
          {result.total > result.pageSize && <Pager info={result} onPage={setPage} />}
          {page > 1 && !result.items.length && <Button variant="outline" onClick={() => setPage(1)}>{t("first")}</Button>}
        </>
      )}
      {editing !== undefined && (
        <MediaEditor initial={editing} onClose={() => setEditing(undefined)} onRefresh={(reset) => {
          if (reset) { setSearch(""); setPage(1); }
          retry();
        }} />
      )}
    </div>
  );
}
